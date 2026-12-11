package dev.houwert.argus.desktop.code

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.code.CodeWorkspace
import dev.houwert.argus.core.code.FileNames
import dev.houwert.argus.core.code.FilePaste
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.runtime.RuntimeTabs
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktopkit.platform.DesktopShell
import java.awt.Toolkit
import java.awt.datatransfer.Clipboard
import java.awt.datatransfer.ClipboardOwner
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import java.awt.datatransfer.Transferable
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What a tree menu acts on: a file, a folder, or the worktree itself (the tree's empty space). */
internal sealed interface TreeTarget {
  val path: String
  val isFolder: Boolean get() = this !is FileAt

  /** Where New File and Paste put things: a file's own folder. */
  val folder: String get() = if (this is FileAt) FileNames.parent(path) else path
  val telemetry: String get() = if (isFolder) "folder" else "file"

  data class FileAt(override val path: String) : TreeTarget
  data class FolderAt(override val path: String) : TreeTarget
  data object Root : TreeTarget { override val path = "" }
}

/** The tree's inline name field. */
internal sealed interface TreeEdit {
  data class Create(val parent: String, val folder: Boolean) : TreeEdit
  data class Rename(val path: String, val folder: Boolean) : TreeEdit
}

/** The file the tree last copied or cut; forgotten once something else lands on the clipboard. */
internal object FileClipboard : ClipboardOwner {
  data class Entry(val sessionId: String, val path: String, val isFolder: Boolean, val cut: Boolean)

  var entry by mutableStateOf<Entry?>(null)
    private set

  /** Puts the file itself (for the file manager) and its path (for text) on the system clipboard. */
  fun put(entry: Entry, absolute: String?) {
    val contents: Transferable = if (absolute == null) StringSelection(entry.path) else FileSelection(File(absolute))
    runCatching { Toolkit.getDefaultToolkit().systemClipboard.setContents(contents, this) }
    this.entry = entry
  }

  fun clear() { entry = null }

  override fun lostOwnership(clipboard: Clipboard?, contents: Transferable?) { entry = null }

  private class FileSelection(private val file: File) : Transferable {
    override fun getTransferDataFlavors() = arrayOf(DataFlavor.javaFileListFlavor, DataFlavor.stringFlavor)
    override fun isDataFlavorSupported(flavor: DataFlavor) = flavor in transferDataFlavors
    override fun getTransferData(flavor: DataFlavor): Any =
      if (flavor == DataFlavor.javaFileListFlavor) listOf(file) else file.path
  }
}

/**
 * The file tree's actions and the state they leave behind (the inline name field, the selected row,
 * open folders, a pending delete). Open tabs follow a move and close on a delete; the route follows both.
 */
internal class FileTreeController(
  private val context: ShellContext,
  val workspace: CodeWorkspace,
  private val scope: CoroutineScope,
  /** The file the route shows. */
  private val shown: () -> String?,
) {
  var edit by mutableStateOf<TreeEdit?>(null)
  var editError by mutableStateOf<String?>(null)
  var selection by mutableStateOf<String?>(null)
  var expanded by mutableStateOf(emptySet<String>())
  var deleting by mutableStateOf<TreeTarget?>(null)
  /** A failed action outside the name field. */
  var failure by mutableStateOf<String?>(null)

  private val sessionId get() = workspace.sessionId
  val canTrash: Boolean get() = DesktopShell.canTrash

  fun beginCreate(folder: String, isFolder: Boolean) {
    expandTo(folder, includingSelf = true)
    editError = null
    edit = TreeEdit.Create(folder, isFolder)
  }

  fun beginRename(target: TreeTarget) {
    if (target == TreeTarget.Root) return
    expandTo(FileNames.parent(target.path), includingSelf = true)
    selection = target.path
    editError = null
    edit = TreeEdit.Rename(target.path, target.isFolder)
  }

  fun cancelEdit() {
    edit = null
    editError = null
  }

  /** Return in the name field, or the field losing focus. */
  fun commit(typed: String) {
    val current = edit ?: return
    scope.launch {
      when (current) {
        is TreeEdit.Create -> when (val name = FileNames.validate(typed, allowsSubfolders = true)) {
          FileNames.Validation.Empty -> cancelEdit()
          is FileNames.Validation.Invalid -> editError = name.reason
          is FileNames.Validation.Valid -> create(FileNames.join(current.parent, name.name), current.folder)
        }
        is TreeEdit.Rename -> when (val name = FileNames.validate(typed, allowsSubfolders = false)) {
          FileNames.Validation.Empty -> cancelEdit()
          is FileNames.Validation.Invalid -> editError = name.reason
          is FileNames.Validation.Valid -> {
            val to = FileNames.join(FileNames.parent(current.path), name.name)
            if (to == current.path) return@launch cancelEdit()
            val error = workspace.move(current.path, to)
            record("rename", if (current.folder) "folder" else "file", error == null)
            if (error != null) return@launch run { editError = error }
            cancelEdit()
            followMove(current.path, to)
            selection = to
          }
        }
      }
    }
  }

  private suspend fun create(path: String, folder: Boolean) {
    val error = if (folder) workspace.createFolder(path) else workspace.createFile(path)
    record(if (folder) "new_folder" else "new_file", if (folder) "folder" else "file", error == null)
    if (error != null) return run { editError = error }
    cancelEdit()
    expandTo(path, includingSelf = folder)
    selection = path
    if (!folder) {
      CodeWorkspaces.openSources[sessionId] = "tree"
      context.navigate(ArgusRoute.SessionCode(sessionId, path))
    }
  }

  fun duplicate(target: TreeTarget) {
    if (target == TreeTarget.Root) return
    val parent = FileNames.parent(target.path)
    val copy = FileNames.join(parent, FileNames.duplicate(FileNames.name(target.path), target.isFolder, workspace.childNames(parent)))
    scope.launch {
      val error = workspace.copy(target.path, copy)
      record("duplicate", target.telemetry, error == null)
      if (error != null) failure = error else selection = copy
    }
  }

  /** After the confirm: to the OS trash when this desktop has one, else gone for good on the host. */
  fun delete(target: TreeTarget) {
    deleting = null
    if (target == TreeTarget.Root) return
    scope.launch {
      val error = if (canTrash) {
        val root = workspace.worktreePath()
        if (root != null && DesktopShell.moveToTrash(File(root, target.path).path)) {
          workspace.forget(target.path)
          workspace.loadFiles()
          null
        } else {
          "Couldn't move it to the trash."
        }
      } else {
        workspace.remove(target.path)
      }
      record("delete", target.telemetry, error == null)
      if (error != null) return@launch run { failure = error }
      expanded = expanded.filterTo(HashSet()) { !FileNames.isInside(it, target.path) }
      if (selection?.let { FileNames.isInside(it, target.path) } == true) selection = null
      val active = shown()
      if (active != null && FileNames.isInside(active, target.path)) {
        context.navigate(ArgusRoute.SessionCode(sessionId, workspace.tabs.value.lastOrNull()))
      }
    }
  }

  fun hasUnsavedEdits(target: TreeTarget): Boolean =
    workspace.documents.value.values.any { FileNames.isInside(it.path, target.path) && it.isDirty }

  fun copy(target: TreeTarget, cut: Boolean) {
    if (target == TreeTarget.Root) return
    scope.launch {
      val root = workspace.worktreePath()
      FileClipboard.put(FileClipboard.Entry(sessionId, target.path, target.isFolder, cut), root?.let { File(it, target.path).path })
      record(if (cut) "cut" else "copy", target.telemetry, true)
    }
  }

  /** What Paste would put down: whichever of the tree's copy and the file manager's files reached the clipboard last. */
  val pasteable: PasteSource?
    get() = PasteSource.choose(FileClipboard.entry, sessionId) {
      runCatching { ExternalPaste.files(Toolkit.getDefaultToolkit().systemClipboard) }.getOrDefault(emptyList())
    }

  fun paste(folder: String) {
    when (val source = pasteable) {
      is PasteSource.InApp -> paste(source.entry, folder)
      is PasteSource.External -> paste(source.files, folder)
      null -> Unit
    }
  }

  /** A cut file moves (once), a copied one is copied, as `name copy` beside a namesake. */
  private fun paste(clip: FileClipboard.Entry, folder: String) {
    FilePaste.refusal(folder, emptyList())?.let { return run { failure = it } }
    val name = FileNames.name(clip.path)
    scope.launch {
      var destination = FileNames.join(folder, name)
      val error = if (clip.cut) {
        if (destination == clip.path) return@launch
        workspace.move(clip.path, destination).also {
          if (it == null) {
            FileClipboard.clear()
            followMove(clip.path, destination)
          }
        }
      } else {
        val taken = workspace.childNames(folder)
        if (name in taken) destination = FileNames.join(folder, FileNames.duplicate(name, clip.isFolder, taken))
        workspace.copy(clip.path, destination)
      }
      record("paste", if (clip.isFolder) "folder" else "file", error == null, "in_app", 1)
      if (error != null) return@launch run { failure = error }
      expandTo(folder, includingSelf = true)
      selection = destination
    }
  }

  /** Files from the file manager, copied straight from disk: the worktree is on this machine. */
  private fun paste(files: List<File>, folder: String) {
    val target = if (files.any { it.isDirectory }) "folder" else "file"
    scope.launch {
      val root = workspace.worktreePath()
      val outcome = if (root == null) {
        ExternalPaste.Outcome.Refused("Argus isn't connected.")
      } else {
        withContext(Dispatchers.IO) {
          try {
            ExternalPaste.paste(files, File(root), folder, workspace.childNames(folder))
          } catch (e: Exception) {
            ExternalPaste.Outcome.Refused("Couldn't paste: ${e.message ?: e.javaClass.simpleName}")
          }
        }
      }
      record("paste", target, outcome is ExternalPaste.Outcome.Pasted, "external", files.size)
      workspace.added((outcome as? ExternalPaste.Outcome.Pasted)?.folders.orEmpty())
      when (outcome) {
        is ExternalPaste.Outcome.Refused -> failure = outcome.reason
        is ExternalPaste.Outcome.Pasted -> {
          expandTo(folder, includingSelf = true)
          selection = outcome.paths.lastOrNull()
        }
      }
    }
  }

  fun copyPath(target: TreeTarget, relative: Boolean) {
    scope.launch {
      val text = if (relative) target.path else {
        val root = workspace.worktreePath() ?: return@launch
        if (target == TreeTarget.Root) root else File(root, target.path).path
      }
      runCatching { Toolkit.getDefaultToolkit().systemClipboard.setContents(StringSelection(text), null) }
      record(if (relative) "copy_relative_path" else "copy_path", target.telemetry, true)
    }
  }

  fun reveal(target: TreeTarget) {
    scope.launch {
      val root = workspace.worktreePath() ?: return@launch
      context.reveal(if (target == TreeTarget.Root) root else File(root, target.path).path)
      record("reveal", target.telemetry, true)
    }
  }

  /** A shell in the folder (a file's own folder), in the session's runtime panel. */
  fun openTerminal(target: TreeTarget) {
    scope.launch {
      val tab = RuntimeServices.of(context.host).terminals.newShell(sessionId, target.folder.ifEmpty { null })
      record("open_terminal", target.telemetry, tab != null)
      if (tab != null) context.openRuntimeTab(RuntimeTabs.TERMINAL, tab.id) else failure = "Couldn't open a terminal there."
    }
  }

  /** The route follows its file to where it moved. */
  private fun followMove(from: String, to: String) {
    expanded = expanded.mapTo(HashSet()) { FileNames.moved(it, from, to) ?: it }
    val active = shown() ?: return
    FileNames.moved(active, from, to)?.let { context.navigate(ArgusRoute.SessionCode(sessionId, it)) }
  }

  private fun expandTo(path: String, includingSelf: Boolean) {
    val parts = path.split('/').filter { it.isNotEmpty() }.let { if (includingSelf) it else it.dropLast(1) }
    expanded = expanded + parts.indices.map { parts.subList(0, it + 1).joinToString("/") }
  }

  private fun record(action: String, target: String, success: Boolean, source: String? = null, count: Int? = null) {
    DesktopTelemetry.capture(DesktopTelemetryEvent.EditorFileAction(action, target, success, source, count?.let(::countBucket)))
  }

  /** How many things one paste put down. */
  private fun countBucket(count: Int): String = when {
    count <= 1 -> "1"
    count <= 5 -> "2-5"
    count <= 20 -> "6-20"
    else -> "21+"
  }
}
