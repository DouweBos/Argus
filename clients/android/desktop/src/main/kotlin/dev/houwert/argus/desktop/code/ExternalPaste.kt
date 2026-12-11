package dev.houwert.argus.desktop.code

import dev.houwert.argus.core.code.FileNames
import dev.houwert.argus.core.code.FilePaste
import java.awt.datatransfer.Clipboard
import java.awt.datatransfer.DataFlavor
import java.io.File
import java.io.IOException
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.StandardCopyOption
import java.nio.file.attribute.BasicFileAttributes

/** What Paste in the file tree puts down: the tree's own copy or cut, or files copied in the file manager. */
internal sealed interface PasteSource {
  data class InApp(val entry: FileClipboard.Entry) : PasteSource
  data class External(val files: List<File>) : PasteSource

  companion object {
    /**
     * Whichever reached the clipboard last: the tree's copy while it still owns the clipboard (and it's this
     * session's), else the file manager's files. Another session's copy put its file there, so it pastes as an outside file.
     */
    fun choose(entry: FileClipboard.Entry?, sessionId: String, files: () -> List<File>): PasteSource? {
      if (entry != null && entry.sessionId == sessionId) return InApp(entry)
      return files().takeIf { it.isNotEmpty() }?.let { External(it) }
    }
  }
}

/** Files and folders copied in Explorer or a Linux file manager, pasted into a worktree on this machine. */
internal object ExternalPaste {
  private val uriList = DataFlavor("text/uri-list;class=java.lang.String")

  /** The files on [clipboard]: a file list, or the `text/uri-list` some Linux file managers offer instead. */
  fun files(clipboard: Clipboard): List<File> = runCatching {
    when {
      clipboard.isDataFlavorAvailable(DataFlavor.javaFileListFlavor) ->
        (clipboard.getData(DataFlavor.javaFileListFlavor) as List<*>).filterIsInstance<File>()
      clipboard.isDataFlavorAvailable(uriList) -> FilePaste.parseUriList(clipboard.getData(uriList) as String).map(::File)
      else -> emptyList()
    }
  }.getOrDefault(emptyList())

  sealed interface Outcome {
    /** Worktree-relative: what was pasted, and which of it are folders. */
    data class Pasted(val paths: List<String>, val folders: List<String>) : Outcome
    data class Refused(val reason: String) : Outcome
  }

  /** Into [folder] of the worktree at [root], beside what the tree [known]s and what's on disk; never over anything. */
  fun paste(files: List<File>, root: File, folder: String, known: Set<String>): Outcome {
    val isFolder = files.map { Files.isDirectory(it.toPath(), LinkOption.NOFOLLOW_LINKS) }
    FilePaste.refusal(folder, files.map { it.name })?.let { return Outcome.Refused(it) }
    val rootPath = root.toPath().toRealPath()
    val destination = rootPath.resolve(folder).toRealPath()
    val separator = File.separatorChar
    if (!FilePaste.isInside(destination.toString(), rootPath.toString(), separator)) {
      return Outcome.Refused("That folder leads outside the worktree.")
    }
    for (file in files) {
      // The parent resolved, not the item: a symlink is copied as the link it is.
      val source = file.absoluteFile.toPath().let { (it.parent?.toRealPath() ?: it).resolve(it.fileName) }
      if (FilePaste.isInside(destination.toString(), source.toString(), separator)) {
        return Outcome.Refused("“${file.name}” can't be pasted into itself.")
      }
    }
    val onDisk = destination.toFile().list()?.toSet().orEmpty()
    val names = FilePaste.names(files.map { it.name }.zip(isFolder), known + onDisk)
    files.zip(names).forEach { (file, name) -> copy(file.toPath(), destination.resolve(name)) }
    val paths = names.map { FileNames.join(folder, it) }
    return Outcome.Pasted(paths, paths.filterIndexed { i, _ -> isFolder[i] })
  }

  /** Recursive, never over anything; symlinks are copied as links and never followed. */
  fun copy(from: Path, to: Path) {
    if (!Files.isDirectory(from, LinkOption.NOFOLLOW_LINKS)) return copyEntry(from, to)
    Files.walkFileTree(from, object : SimpleFileVisitor<Path>() {
      override fun preVisitDirectory(dir: Path, attrs: BasicFileAttributes): FileVisitResult {
        Files.createDirectory(to.resolve(from.relativize(dir).toString()))
        return FileVisitResult.CONTINUE
      }

      override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
        copyEntry(file, to.resolve(from.relativize(file).toString()))
        return FileVisitResult.CONTINUE
      }

      override fun visitFileFailed(file: Path, exc: IOException): FileVisitResult = throw exc
    })
  }

  private fun copyEntry(from: Path, to: Path) {
    Files.copy(from, to, LinkOption.NOFOLLOW_LINKS, StandardCopyOption.COPY_ATTRIBUTES)
  }
}
