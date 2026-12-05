package dev.houwert.argus.core.code

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.LspContentChange
import dev.houwert.argus.kit.protocol.generated.LspDiagnostic
import dev.houwert.argus.kit.protocol.generated.LspDiagnosticsEvent
import dev.houwert.argus.kit.protocol.generated.LspHover
import dev.houwert.argus.kit.protocol.generated.LspLocation
import dev.houwert.argus.kit.protocol.generated.LspPosition
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonElement

/**
 * The session's language servers as the code panel uses them, over the host's `lsp_*` commands:
 * open documents are synced in full, diagnostics arrive as `lsp:diagnostics:<sessionId>` broadcasts
 * once the client subscribes to `lsp:<sessionId>`, and hover and go to definition ask on demand.
 * A file with no server (by extension) is never sent.
 */
class CodeLanguage(val sessionId: String, private val backend: () -> HostBackend?) {
  private val _diagnostics = MutableStateFlow(emptyMap<String, List<LspDiagnostic>>())
  val diagnostics: StateFlow<Map<String, List<LspDiagnostic>>> = _diagnostics.asStateFlow()

  /** Paths open on the host, with the version last sent. */
  private val opened = HashMap<String, Long>()

  val subscription: String get() = "lsp:$sessionId"

  suspend fun subscribe(on: Boolean) {
    runCatching { backend()?.subscribe(subscription, on) }
  }

  /** Opens or updates [path] on its server; a no-op for files no server takes or a version already sent. */
  suspend fun sync(path: String, text: String, version: Long) {
    val languageId = languageId(path) ?: return
    val live = backend() ?: return
    val sent = opened[path]
    if (sent == version) return
    runCatching {
      if (sent == null) {
        live.request(Commands.LspDidOpen, CommandsTypes.LspDidOpenParams(sessionId, path, languageId, version, text))
      } else {
        live.request(Commands.LspDidChange, CommandsTypes.LspDidChangeParams(sessionId, path, version, listOf(LspContentChange(text = text))))
      }
      opened[path] = version
    }
  }

  suspend fun close(path: String) {
    if (opened.remove(path) == null) return
    _diagnostics.update { it - path }
    runCatching { backend()?.request(Commands.LspDidClose, CommandsTypes.LspDidCloseParams(sessionId, path)) }
  }

  /** The host forgot the documents with the connection; they go again on the next sync. */
  fun forgetOpened() {
    opened.clear()
  }

  suspend fun hover(path: String, text: String, offset: Int): LspHover? {
    if (path !in opened) return null
    return runCatching {
      backend()?.request(Commands.LspHover, CommandsTypes.LspHoverParams(sessionId, path, LspText.position(text, offset)))
    }.getOrNull()
  }

  suspend fun definition(path: String, text: String, offset: Int): List<LspLocation> {
    if (path !in opened) return emptyList()
    return runCatching {
      backend()?.request(Commands.LspDefinition, CommandsTypes.LspDefinitionParams(sessionId, path, LspText.position(text, offset)))
    }.getOrNull().orEmpty()
  }

  /** A raw host broadcast; takes this session's diagnostics and ignores the rest. */
  fun receive(channel: String, args: List<JsonElement>) {
    if (channel != "lsp:diagnostics:$sessionId") return
    val payload = args.firstOrNull() ?: return
    val event = runCatching { ProtocolJson.decode(LspDiagnosticsEvent.serializer(), payload) }.getOrNull() ?: return
    _diagnostics.update { it + (event.relativePath to event.diagnostics) }
  }

  companion object {
    /** The LSP `languageId` the host maps to a server, by extension; null for files no server takes. */
    fun languageId(path: String): String? = EXTENSIONS[path.substringAfterLast('.', "").lowercase()]

    // Twin of the host's `EXTENSIONS` in `services/lsp/servers.ts`.
    private val EXTENSIONS = mapOf(
      "ts" to "typescript", "mts" to "typescript", "cts" to "typescript", "tsx" to "typescriptreact",
      "js" to "javascript", "mjs" to "javascript", "cjs" to "javascript", "jsx" to "javascriptreact",
      "json" to "json", "jsonc" to "jsonc", "css" to "css", "scss" to "scss", "less" to "less",
      "html" to "html", "htm" to "html", "yaml" to "yaml", "yml" to "yaml", "swift" to "swift",
      "c" to "c", "h" to "objective-c", "m" to "objective-c", "mm" to "objective-cpp", "cc" to "cpp",
      "cpp" to "cpp", "hpp" to "cpp", "kt" to "kotlin", "kts" to "kotlin", "py" to "python",
      "go" to "go", "rs" to "rust", "rb" to "ruby",
    )
  }
}

/** Offsets in a string to LSP positions and back: 0-based lines, UTF-16 characters (Kotlin's own). */
object LspText {
  fun position(text: String, offset: Int): LspPosition {
    val clamped = offset.coerceIn(0, text.length)
    var line = 0
    var lineStart = 0
    for (i in 0 until clamped) {
      if (text[i] == '\n') {
        line++
        lineStart = i + 1
      }
    }
    return LspPosition(line.toLong(), (clamped - lineStart).toLong())
  }

  fun offset(text: String, position: LspPosition): Int {
    var line = 0L
    var i = 0
    while (line < position.line && i < text.length) {
      if (text[i] == '\n') line++
      i++
    }
    val lineEnd = text.indexOf('\n', i).let { if (it < 0) text.length else it }
    return (i + position.character.toInt()).coerceAtMost(lineEnd)
  }
}
