package dev.houwert.argus.core.code

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.CodeFile
import dev.houwert.argus.kit.protocol.generated.CodeFileEol
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * One session's code editor over the host's admin-tier `code_*` commands: the worktree's files,
 * the tabs open (per-session view state, not a route) and each tab's document.
 *
 * Single-threaded: call from the UI dispatcher.
 */
class CodeWorkspace(val sessionId: String, private val backend: () -> HostBackend?) {
  private val _files = MutableStateFlow<List<String>?>(null)
  /** Every tracked and untracked, non-ignored path; null until loaded. */
  val files: StateFlow<List<String>?> = _files.asStateFlow()

  private val _tabs = MutableStateFlow(emptyList<String>())
  val tabs: StateFlow<List<String>> = _tabs.asStateFlow()

  private val _documents = MutableStateFlow(emptyMap<String, Document>())
  val documents: StateFlow<Map<String, Document>> = _documents.asStateFlow()

  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()

  /** A file as read from disk, and what the editor holds for it, line endings normalised to `\n`. */
  data class Document(val path: String, val disk: CodeFile, val text: String = normalise(disk.content), val version: Long = 1) {
    val isDirty: Boolean get() = text != normalise(disk.content)
    val isReadOnly: Boolean get() = disk.readOnlyReason != null

    /** What goes back to disk: the file's own line endings restored. */
    val contentForDisk: String get() = if (disk.eol == CodeFileEol.crlf) text.replace("\n", "\r\n") else text
  }

  enum class SaveOutcome { Saved, Conflict, Failed }

  /** The editor's text for [path]; each change bumps its version (the language server counts on it). */
  fun edit(path: String, text: String) {
    val doc = _documents.value[path] ?: return
    if (doc.isReadOnly || doc.text == text) return
    replace(doc.copy(text = text, version = doc.version + 1))
  }

  /**
   * Writes [path] if the file on disk is still the one it was read from; [Conflict] when someone
   * else changed it, which [force] overwrites.
   */
  suspend fun save(path: String, force: Boolean = false): SaveOutcome {
    val doc = _documents.value[path] ?: return SaveOutcome.Failed
    if (doc.isReadOnly) return SaveOutcome.Failed
    val content = doc.contentForDisk
    val result = call(Commands.CodeWriteFile, CommandsTypes.CodeWriteFileParams(sessionId, path, content, doc.disk.hash, force))
      ?: return SaveOutcome.Failed
    if (!result.ok) return if (result.conflict != null) SaveOutcome.Conflict else SaveOutcome.Failed
    val saved = doc.disk.copy(content = content, hash = result.hash ?: doc.disk.hash, mtimeMs = result.mtimeMs ?: doc.disk.mtimeMs)
    // Typing that landed while the write was out stays in the buffer.
    val now = _documents.value[path] ?: return SaveOutcome.Saved
    replace(now.copy(disk = saved))
    return SaveOutcome.Saved
  }

  suspend fun loadFiles() {
    call(Commands.ListSessionFiles, CommandsTypes.ListSessionFilesParams(sessionId))?.let { _files.value = it.sorted() }
  }

  /** Opens [path] in a tab (reading it the first time) and keeps the tab order stable. */
  suspend fun open(path: String): Document? {
    if (path !in _tabs.value) _tabs.update { it + path }
    _documents.value[path]?.let { return it }
    return reload(path)
  }

  /** Reads [path] from disk again, replacing what the tab holds. */
  suspend fun reload(path: String): Document? {
    val file = call(Commands.CodeReadFile, CommandsTypes.CodeReadFileParams(sessionId, path)) ?: return null
    val doc = Document(path, file)
    _documents.update { it + (path to doc) }
    return doc
  }

  /** Closes a tab; the tab to show next, if the closed one was showing: its right neighbour, else its left. */
  fun close(path: String): String? {
    val tabs = _tabs.value
    val index = tabs.indexOf(path)
    if (index < 0) return null
    _tabs.value = tabs - path
    _documents.update { it - path }
    val rest = _tabs.value
    return rest.getOrNull(index) ?: rest.getOrNull(index - 1)
  }

  companion object {
    fun normalise(text: String): String = if ('\r' in text) text.replace("\r\n", "\n") else text
  }

  internal fun replace(doc: Document) {
    _documents.update { it + (doc.path to doc) }
  }

  fun dismissError() {
    _error.value = null
  }

  internal suspend fun <P, R> call(command: RemoteCommand<P, R>, params: P): R? {
    val live = backend() ?: return null
    return try {
      live.request(command, params).also { _error.value = null }
    } catch (e: kotlin.coroutines.cancellation.CancellationException) {
      throw e
    } catch (e: Exception) {
      _error.value = e.message ?: "The host couldn't do that."
      null
    }
  }
}
