package dev.houwert.argus.core.terminals

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.observeIpc
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.BrowserPresetConfig
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import java.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * A session's terminals on the host, for the desktop that types into them: the tabs, which run
 * commands are going, and the byte streams views draw. PTYs live on the host, so this only ever
 * mirrors them. A port of the Mac's `TerminalsStore`; every call runs on [scope]'s (UI) thread.
 */
class TerminalsStore(
  private val scope: CoroutineScope,
  private val backend: () -> HostBackend?,
) {
  data class Tab(
    val id: String,
    val sessionId: String,
    val title: String,
    /** The project run command this terminal runs, if it is one. */
    val runTitle: String? = null,
    val exitCode: Int? = null,
    /** The `workspace_env` values (ports and the like) Argus injected at spawn, in config order. */
    val workspaceEnv: List<Pair<String, String>> = emptyList(),
  ) {
    val exited: Boolean get() = exitCode != null
    val isRun: Boolean get() = runTitle != null
  }

  data class RunCommand(val title: String, val command: String)

  /** Run commands, auto-opened terminals and the browser's start, from a project's settings. */
  data class ProjectConfig(
    val run: List<RunCommand> = emptyList(),
    val terminals: List<Pair<String, String>> = emptyList(),
    val singleRuntime: Boolean = false,
    /** Where the session's browser starts, and the project's own viewport presets. */
    val browserUrl: String? = null,
    val browserPresets: List<BrowserPresetConfig> = emptyList(),
  )

  /** A run another session of the same project still has going, which a `single_runtime` project must stop first. */
  data class Conflict(val sessionId: String, val terminalId: String, val title: String)

  /** A run started somewhere the user didn't press Run (an agent's `trigger_run`): the window brings it up. */
  data class Reveal(val sessionId: String, val terminalId: String, val nonce: Int)

  private val _tabsBySession = MutableStateFlow<Map<String, List<Tab>>>(emptyMap())
  val tabsBySession: StateFlow<Map<String, List<Tab>>> = _tabsBySession.asStateFlow()
  private val _activeBySession = MutableStateFlow<Map<String, String>>(emptyMap())
  val activeBySession: StateFlow<Map<String, String>> = _activeBySession.asStateFlow()
  private val _configByRepo = MutableStateFlow<Map<String, ProjectConfig>>(emptyMap())
  val configByRepo: StateFlow<Map<String, ProjectConfig>> = _configByRepo.asStateFlow()
  private val _revealed = MutableStateFlow<Reveal?>(null)
  val revealed: StateFlow<Reveal?> = _revealed.asStateFlow()
  private val _lastError = MutableStateFlow<String?>(null)
  val lastError: StateFlow<String?> = _lastError.asStateFlow()

  private val subscribed = mutableSetOf<String>()
  private val opened = mutableSetOf<String>()
  private val feeds = mutableMapOf<String, TerminalFeed>()
  private val sinks = mutableMapOf<String, (TerminalFeed.Output) -> Unit>()
  /** Which attach owns each sink: a view rebuilt elsewhere attaches before the old one detaches. */
  private val attachments = mutableMapOf<String, Any>()
  /** Each terminal's last write: a paste is several writes that must land in order. */
  private val writeTails = mutableMapOf<String, Job>()
  private var revealNonce = 0

  /** Follow [host]'s raw broadcasts and reconnects. Returns the call that stops. */
  fun bind(host: HostStore): () -> Unit {
    val stopIpc = host.observeIpc { channel, args, seq -> ipc(channel, args, seq) }
    val reconnects = scope.launch {
      host.connection.drop(1).collect { if (it == Transport.State.Ready) reconnected() }
    }
    return {
      stopIpc()
      reconnects.cancel()
    }
  }

  // Reading

  /** Run tabs first, pinned, as in the Mac app. */
  fun tabs(sessionId: String): List<Tab> {
    val tabs = _tabsBySession.value[sessionId].orEmpty()
    return tabs.filter { it.isRun } + tabs.filterNot { it.isRun }
  }

  fun tab(terminalId: String): Tab? = _tabsBySession.value.values.flatten().firstOrNull { it.id == terminalId }

  fun active(sessionId: String): Tab? {
    val tabs = tabs(sessionId)
    return tabs.firstOrNull { it.id == _activeBySession.value[sessionId] } ?: tabs.firstOrNull()
  }

  /** The live terminal running [title] in this session, if any. */
  fun running(title: String, sessionId: String): Tab? =
    _tabsBySession.value[sessionId]?.firstOrNull { it.runTitle == title && !it.exited }

  val runningRuns: List<Tab> get() = _tabsBySession.value.values.flatten().filter { it.isRun && !it.exited }

  fun clearError() { _lastError.value = null }

  // Loading

  suspend fun loadConfig(repoRoot: String) {
    val backend = backend() ?: return
    val config = runCatching { backend.request(Commands.ReadArgusConfig, CommandsTypes.ReadArgusConfigParams(repoRoot)) }.getOrNull() ?: return
    val next = ProjectConfig(
      run = config.run.map { RunCommand(it.title, it.command) },
      terminals = config.terminals.map { it.name to it.dir },
      singleRuntime = config.singleRuntime ?: false,
      browserUrl = config.browserUrl,
      browserPresets = config.browserPresets,
    )
    _configByRepo.update { it + (repoRoot to next) }
  }

  /** The host's live terminals for a session; they outlive any window. */
  suspend fun refresh(sessionId: String) {
    val backend = backend() ?: return
    val live = runCatching { backend.request(Commands.ListTerminals, CommandsTypes.ListTerminalsParams(sessionId)) }.getOrNull() ?: return
    val ids = live.map { it.id }.toSet()
    // Gone from the host while we weren't looking; exited run tabs stay so their output can still be read.
    val tabs = _tabsBySession.value[sessionId].orEmpty().filter { it.id in ids || (it.isRun && it.exited) }.toMutableList()
    for (terminal in live) {
      val env = terminal.workspaceEnv.orEmpty().map { it.name to it.value }
      val index = tabs.indexOfFirst { it.id == terminal.id }
      if (index >= 0) {
        tabs[index] = tabs[index].copy(workspaceEnv = env)
      } else {
        tabs += Tab(terminal.id, sessionId, terminal.title ?: terminal.runTitle ?: "Shell", terminal.runTitle, workspaceEnv = env)
      }
    }
    set(sessionId, tabs)
    for (tab in tabs) if (!tab.exited) subscribe(tab.id)
  }

  /** The first time a session's terminals are shown: reattach, else the project's terminals, else one shell. */
  suspend fun open(sessionId: String, repoRoot: String) {
    loadConfig(repoRoot)
    refresh(sessionId)
    if (!opened.add(sessionId)) return
    // The setup pipeline's PTY doesn't count: config terminals open beside it.
    if (_tabsBySession.value[sessionId].orEmpty().any { it.title != SETUP_TITLE }) return
    for ((name, dir) in _configByRepo.value[repoRoot]?.terminals.orEmpty()) {
      create(sessionId, dir.ifEmpty { null }, name.ifEmpty { dir.ifEmpty { "Shell" } })
    }
    if (_tabsBySession.value[sessionId].orEmpty().none { it.title != SETUP_TITLE }) create(sessionId, null, "Shell 1")
  }

  // Actions

  /** A shell in the worktree, or in [subDir] of it (named after that folder). */
  suspend fun newShell(sessionId: String, subDir: String? = null): Tab? {
    opened += sessionId
    if (!subDir.isNullOrEmpty()) return create(sessionId, subDir, subDir.substringAfterLast('/'))
    val count = _tabsBySession.value[sessionId].orEmpty().count { !it.isRun && it.title != SETUP_TITLE }
    return create(sessionId, null, "Shell ${count + 1}")
  }

  private suspend fun create(sessionId: String, subDir: String?, title: String): Tab? {
    val backend = backend() ?: return null
    return try {
      val id = backend.request(Commands.CreateTerminal, CommandsTypes.CreateTerminalParams(sessionId, subDir, title))
      val tab = Tab(id, sessionId, title)
      set(sessionId, _tabsBySession.value[sessionId].orEmpty() + tab)
      select(id, sessionId)
      subscribe(id)
      tab
    } catch (e: Exception) {
      _lastError.value = HostStore.describe(e)
      null
    }
  }

  /** Runs another session of the same project has going. Only sessions this app has loaded are known. */
  fun conflicts(sessionId: String, sessionsInRepo: Set<String>): List<Conflict> =
    runningRuns.filter { it.sessionId != sessionId && it.sessionId in sessionsInRepo }
      .map { Conflict(it.sessionId, it.id, it.runTitle ?: it.title) }

  /** Start (or restart) one of the project's run commands; the host resolves it from the project settings. */
  suspend fun run(title: String, sessionId: String): Tab? {
    val backend = backend() ?: return null
    // The panel this reveals would otherwise open a default shell over the run.
    opened += sessionId
    return try {
      val result = backend.request(Commands.CreateRunTerminal, CommandsTypes.CreateRunTerminalParams(sessionId, title))
      register(sessionId, result.title, result.sessionId, result.dependencies.map { it.sessionId to it.title })
    } catch (e: Exception) {
      _lastError.value = HostStore.describe(e)
      null
    }
  }

  /** SIGINT, then harder; the tab flips to exited when the host says so. */
  suspend fun stop(terminalId: String) {
    runCatching { backend()?.request(Commands.StopTerminal, CommandsTypes.StopTerminalParams(terminalId)) }
  }

  /** Stop runs and wait for them to exit, so a replacement doesn't race them for a port. */
  suspend fun stopAndWait(terminalIds: List<String>, timeoutMs: Long = 8_000) {
    terminalIds.forEach { stop(it) }
    val deadline = System.currentTimeMillis() + timeoutMs
    while (System.currentTimeMillis() < deadline && terminalIds.any { id -> tab(id)?.exited == false }) delay(100)
  }

  /** Closing a tab kills its process. */
  suspend fun close(terminalId: String) {
    val tab = tab(terminalId) ?: return
    remove(tab)
    runCatching { backend()?.request(Commands.DestroyTerminal, CommandsTypes.DestroyTerminalParams(terminalId)) }
  }

  suspend fun rename(terminalId: String, title: String) {
    val trimmed = title.trim()
    val tab = tab(terminalId) ?: return
    if (trimmed.isEmpty()) return
    update(tab.sessionId, terminalId) { it.copy(title = trimmed) }
    runCatching { backend()?.request(Commands.UpdateTerminalTitle, CommandsTypes.UpdateTerminalTitleParams(terminalId, trimmed)) }
  }

  fun select(terminalId: String, sessionId: String) {
    _activeBySession.update { it + (sessionId to terminalId) }
  }

  // I/O

  /** Draw a terminal: replay what it printed so far, then stream it live. Returns the detach. */
  fun attach(terminalId: String, sink: (TerminalFeed.Output) -> Unit): () -> Unit {
    val token = Any()
    attachments[terminalId] = token
    sinks[terminalId] = sink
    scope.launch { replay(terminalId) }
    return {
      if (attachments[terminalId] === token) {
        attachments.remove(terminalId)
        sinks.remove(terminalId)
        feeds.remove(terminalId)
      }
    }
  }

  private suspend fun replay(terminalId: String) {
    val backend = backend() ?: return
    subscribe(terminalId)
    val feed = TerminalFeed()
    feed.beginReplay()
    feeds[terminalId] = feed
    val (scrollback, seq) = runCatching {
      backend.sequencedRequest(Commands.TerminalScrollback, CommandsTypes.TerminalScrollbackParams(terminalId))
    }.getOrNull() ?: return run { feeds.remove(terminalId) }
    if (sinks[terminalId] == null) return run { feeds.remove(terminalId) }
    val data = runCatching { Base64.getDecoder().decode(scrollback.data) }.getOrDefault(ByteArray(0))
    val exitCode = if (scrollback.exited) (scrollback.exitCode ?: -1.0).toInt() else null
    if (exitCode != null && tab(terminalId)?.exited == false) exited(terminalId, exitCode)
    emit(terminalId, feeds[terminalId]?.replay(data, exitCode, seq).orEmpty())
  }

  /** Keystrokes and pastes, in order. */
  fun write(terminalId: String, bytes: ByteArray) {
    val backend = backend() ?: return
    val previous = writeTails[terminalId]
    val encoded = Base64.getEncoder().encodeToString(bytes)
    writeTails[terminalId] = scope.launch {
      previous?.join()
      runCatching { backend.request(Commands.TerminalWrite, CommandsTypes.TerminalWriteParams(terminalId, encoded)) }
    }
  }

  fun resize(terminalId: String, cols: Int, rows: Int) {
    if (cols <= 0 || rows <= 0) return
    val backend = backend() ?: return
    scope.launch {
      runCatching { backend.request(Commands.TerminalResize, CommandsTypes.TerminalResizeParams(terminalId, cols.toDouble(), rows.toDouble())) }
    }
  }

  // Events

  /** A raw host broadcast. True when it was a terminal's. */
  fun ipc(channel: String, args: List<JsonElement>, seq: Int): Boolean {
    if (channel == "run:triggered") {
      (args.firstOrNull() as? JsonObject)?.let(::runTriggered)
      return true
    }
    val parts = channel.split(":", limit = 3)
    if (parts.size != 3 || parts[0] != "terminal") return false
    val terminalId = parts[2]
    when (parts[1]) {
      "data" -> {
        val text = args.firstOrNull()?.jsonPrimitive?.contentOrNull ?: return true
        val bytes = runCatching { Base64.getDecoder().decode(text) }.getOrNull() ?: return true
        deliver(terminalId, TerminalFeed.Live.Data(bytes), seq)
      }
      "exit" -> {
        val code = args.firstOrNull()?.jsonPrimitive?.doubleOrNull?.toInt() ?: -1
        exited(terminalId, code)
        deliver(terminalId, TerminalFeed.Live.Exit(code), seq)
      }
      else -> return false
    }
    return true
  }

  /** The connection came back: the host forgot our subscriptions, and may have restarted with none of these terminals. */
  suspend fun reconnected() {
    subscribed.clear()
    for (sessionId in _tabsBySession.value.keys.toList()) refresh(sessionId)
    for (terminalId in sinks.keys.toList()) replay(terminalId)
  }

  private fun deliver(terminalId: String, event: TerminalFeed.Live, seq: Int) {
    if (sinks[terminalId] == null) return
    val feed = feeds[terminalId] ?: return
    emit(terminalId, feed.live(event, seq))
  }

  private fun emit(terminalId: String, outputs: List<TerminalFeed.Output>) {
    val sink = sinks[terminalId] ?: return
    outputs.forEach(sink)
  }

  private fun exited(terminalId: String, code: Int) {
    val tab = tab(terminalId) ?: return
    subscribed -= terminalId
    // A shell that exits closes its tab; a run's output stays readable.
    if (tab.isRun) update(tab.sessionId, terminalId) { it.copy(exitCode = code) } else remove(tab)
  }

  private fun runTriggered(payload: JsonObject) {
    val sessionId = payload["sessionId"]?.jsonPrimitive?.contentOrNull ?: return
    val title = payload["title"]?.jsonPrimitive?.contentOrNull ?: return
    val terminalId = payload["terminalSessionId"]?.jsonPrimitive?.contentOrNull ?: return
    val dependencies = runCatching {
      payload["dependencies"]?.jsonArray?.mapNotNull { item ->
        val dependency = item.jsonObject
        val id = dependency["sessionId"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
        val runTitle = dependency["title"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
        id to runTitle
      }
    }.getOrNull().orEmpty()
    opened += sessionId
    scope.launch {
      register(sessionId, title, terminalId, dependencies)
      revealNonce += 1
      _revealed.value = Reveal(sessionId, terminalId, revealNonce)
    }
  }

  private suspend fun register(sessionId: String, title: String, terminalId: String, dependencies: List<Pair<String, String>>): Tab? {
    val tabs = _tabsBySession.value[sessionId].orEmpty().toMutableList()
    for ((id, runTitle) in dependencies + (terminalId to title)) {
      // A restarted run replaces its exited (or killed) predecessor.
      tabs.removeAll { it.runTitle == runTitle && it.id != id }
      if (tabs.none { it.id == id }) tabs += Tab(id, sessionId, runTitle, runTitle)
    }
    set(sessionId, tabs)
    select(terminalId, sessionId)
    for ((id, _) in dependencies) subscribe(id)
    subscribe(terminalId)
    // A quick command can exit before the subscription lands; ask the host.
    for ((id, _) in dependencies + (terminalId to title)) catchUpExit(id)
    return tab(terminalId)
  }

  private suspend fun catchUpExit(terminalId: String) {
    val backend = backend() ?: return
    val scrollback = runCatching { backend.request(Commands.TerminalScrollback, CommandsTypes.TerminalScrollbackParams(terminalId)) }.getOrNull() ?: return
    if (scrollback.exited && tab(terminalId)?.exited == false) exited(terminalId, (scrollback.exitCode ?: -1.0).toInt())
  }

  private suspend fun subscribe(terminalId: String) {
    val backend = backend() ?: return
    if (!subscribed.add(terminalId)) return
    runCatching { backend.subscribe("terminal:$terminalId", true) }
  }

  // State

  private fun set(sessionId: String, tabs: List<Tab>) {
    _tabsBySession.update { it + (sessionId to tabs) }
  }

  private fun update(sessionId: String, terminalId: String, change: (Tab) -> Tab) {
    set(sessionId, _tabsBySession.value[sessionId].orEmpty().map { if (it.id == terminalId) change(it) else it })
  }

  private fun remove(tab: Tab) {
    set(tab.sessionId, _tabsBySession.value[tab.sessionId].orEmpty().filter { it.id != tab.id })
    if (_activeBySession.value[tab.sessionId] == tab.id) _activeBySession.update { it - tab.sessionId }
    subscribed -= tab.id
    attachments.remove(tab.id)
    sinks.remove(tab.id)
    feeds.remove(tab.id)
    val backend = backend() ?: return
    scope.launch { runCatching { backend.subscribe("terminal:${tab.id}", false) } }
  }

  companion object {
    /** What the host calls a session's setup PTY. */
    const val SETUP_TITLE = "Setup"
  }
}
