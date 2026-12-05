package dev.houwert.argus.desktop.host

import dev.houwert.argus.kit.net.LocalSockets
import java.io.File
import kotlin.concurrent.thread
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlin.time.TimeSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Runs the bundled Node host: launches it on `ARGUS_HOME`, waits for its UI socket, restarts it
 * with backoff when it crashes, streams its output to `logs/host.log`, and stops it on quit.
 *
 * Never starts a second host on a home someone else holds: when the holder advertises its UI
 * socket this app attaches to it as a second window, otherwise it reports the holder. It only
 * takes over when asked to, and an attach-only supervisor never launches, takes over or signals.
 *
 * Every state change runs on [scope], which must be single-threaded (the UI thread).
 */
class HostSupervisor(
  val configuration: Configuration,
  private val scope: CoroutineScope,
  private val ownerPid: Long = ProcessHandle.current().pid(),
) {
  data class Configuration(
    val node: String,
    val hostScript: File,
    /** `ARGUS_RESOURCES`: conductor, prompts… null in a checkout. */
    val resources: File?,
    val home: File,
    val environment: Map<String, String> = emptyMap(),
    /** Only ever a client of whoever runs [home]: never a host of its own. */
    val attachOnly: Boolean = false,
    val socketPath: String = LocalSockets.defaultPath(home.path),
  ) {
    val logFile: File get() = File(home, "logs/host.log")

    fun arguments(ownerPid: Long): List<String> = listOf(
      node,
      // Node's ~4 GB default heap OOM-crashed long-running hosts.
      "--max-old-space-size=8192",
      hostScript.path, "--desktop",
      "--ui-socket", socketPath,
      "--owner-pid", ownerPid.toString(),
    )
  }

  sealed interface State {
    data object Idle : State
    data object Starting : State
    data object Running : State
    /** Connected to another app's host as a second window. */
    data class Attached(val holder: HostLockRecord) : State
    /** Another app's host is on this home and can't be attached to. */
    data class Locked(val holder: HostLockRecord) : State
    /** The host this app was attached to went away; reattaches if one returns. */
    data class HolderExited(val holder: HostLockRecord) : State
    /** Attach-only, and nothing runs on this home yet. */
    data object WaitingForHost : State
    data class HandingOver(val holder: HostLockRecord) : State
    data class Restarting(val attempt: Int) : State
    data class Failed(val message: String) : State
    data object Stopped : State
  }

  /** What happened, for telemetry. Never carries paths or output. */
  sealed interface Event {
    data class Started(val restarts: Int) : Event
    data class Crashed(val exitCode: Int, val attempt: Int) : Event
    data class GaveUp(val crashes: Int) : Event
    data class LockConflict(val holder: String) : Event
    data class Handover(val holder: String, val success: Boolean) : Event
    data class AttachedTo(val holder: String) : Event
    data class HolderExited(val holder: String) : Event
  }

  private val _state = MutableStateFlow<State>(State.Idle)
  val state: StateFlow<State> = _state.asStateFlow()
  var onEvent: (Event) -> Unit = {}

  private var process: Process? = null
  private val crashes = ArrayDeque<TimeSource.Monotonic.ValueTimeMark>()
  private var restarts = 0
  private var stopping = false
  private var watch: Job? = null

  /** The socket to connect to: ours, or the one the holder we attached to advertises. */
  val socketPath: String?
    get() = when (val s = _state.value) {
      State.Running -> configuration.socketPath
      is State.Attached -> s.holder.socket
      else -> null
    }

  fun start() {
    stopping = false
    val holder = HostLock.read(configuration.home)
    if (holder != null) {
      if (canAttach(holder)) return attach(holder)
      // An orphan of a previous run of this app: its supervisor is gone, so nobody else will stop it.
      if (!configuration.attachOnly && holder.owner in OWN_LOCK_OWNERS && !HostLock.isAlive(holder.ownerPid)) {
        ProcessHandle.of(holder.pid).ifPresent { it.destroy() }
        _state.value = State.Starting
        scope.launch {
          HostLock.waitForRelease(configuration.home, 15.seconds)
          launch()
        }
        return
      }
      if (holder.ownerPid != ownerPid || configuration.attachOnly) return lock(holder)
    }
    if (configuration.attachOnly) {
      _state.value = State.WaitingForHost
      follow()
      return
    }
    launch()
  }

  /** Advertised on our own home's socket, in a protocol we speak. */
  fun canAttach(holder: HostLockRecord): Boolean {
    val socket = holder.socket ?: return false
    if (!holder.attachable || holder.ownerPid == ownerPid) return false
    return sameSocket(socket, configuration.socketPath)
  }

  private fun lock(holder: HostLockRecord) {
    _state.value = State.Locked(holder)
    onEvent(Event.LockConflict(holder.owner))
    follow()
  }

  private fun attach(holder: HostLockRecord) {
    _state.value = State.Attached(holder)
    onEvent(Event.AttachedTo(holder.owner))
    follow()
  }

  /** Track the lock: follow a holder that restarts, notice one that leaves, attach to whoever comes next. */
  private fun follow() {
    watch?.cancel()
    watch = scope.launch {
      while (isActive) {
        delay(WATCH_INTERVAL)
        lockMoved(HostLock.read(configuration.home))
      }
    }
  }

  internal fun lockMoved(current: HostLockRecord?) {
    when (val s = _state.value) {
      is State.Attached -> when {
        current == null -> {
          _state.value = State.HolderExited(s.holder)
          onEvent(Event.HolderExited(s.holder.owner))
        }
        current.pid != s.holder.pid || current.socket != s.holder.socket ->
          if (canAttach(current)) attach(current) else lock(current)
      }
      is State.Locked -> when {
        current == null -> _state.value = if (configuration.attachOnly) State.WaitingForHost else State.HolderExited(s.holder)
        canAttach(current) -> attach(current)
        current.pid != s.holder.pid -> _state.value = State.Locked(current)
      }
      is State.HolderExited, State.WaitingForHost ->
        if (current != null) { if (canAttach(current)) attach(current) else lock(current) }
      else -> Unit
    }
  }

  private fun stopFollowing() {
    watch?.cancel()
    watch = null
  }

  /** Ask the app holding the home to quit, then start ours. Never for an attach-only app. */
  fun takeOver() {
    if (configuration.attachOnly) return
    val holder = when (val s = _state.value) {
      is State.Locked -> s.holder
      is State.Attached -> s.holder
      else -> return
    }
    stopFollowing()
    _state.value = State.HandingOver(holder)
    HostLock.askToQuit(holder)
    scope.launch {
      val released = HostLock.waitForRelease(configuration.home, 30.seconds)
      onEvent(Event.Handover(holder.owner, released))
      if (released) launch() else lock(HostLock.read(configuration.home) ?: holder)
    }
  }

  /** Terminate, then wait for the host's own shutdown; force-kill past [timeout]. */
  suspend fun stop(timeout: Duration = 15.seconds) {
    stopping = true
    stopFollowing()
    val running = process?.takeIf { it.isAlive }
    if (running == null) {
      _state.value = State.Stopped
      return
    }
    running.destroy()
    val deadline = TimeSource.Monotonic.markNow() + timeout
    while (running.isAlive && deadline.hasNotPassedNow()) delay(100.milliseconds)
    if (running.isAlive) running.destroyForcibly()
    process = null
    _state.value = State.Stopped
  }

  /** Clear a failed state and try again from scratch. */
  fun retry() {
    crashes.clear()
    start()
  }

  private fun launch() {
    if (stopping || configuration.attachOnly) return
    stopFollowing()
    _state.value = if (restarts == 0) State.Starting else State.Restarting(restarts)
    val log = LogSink(configuration.logFile, MAX_LOG_BYTES)
    val builder = ProcessBuilder(configuration.arguments(ownerPid))
      .directory(configuration.home.apply { mkdirs() })
      .redirectErrorStream(true)
    builder.environment()["ARGUS_HOME"] = configuration.home.path
    configuration.resources?.let { builder.environment()["ARGUS_RESOURCES"] = it.path }
    builder.environment().putAll(configuration.environment)
    val started = try {
      builder.start()
    } catch (e: Exception) {
      _state.value = State.Failed("Couldn't start the Argus host: ${e.message}")
      return
    }
    process = started
    thread(name = "argus-host-output", isDaemon = true) {
      started.inputStream.bufferedReader().useLines { lines ->
        for (line in lines) {
          log.write((line + "\n").encodeToByteArray())
          if (line.startsWith(READY_LINE)) scope.launch { didBecomeReady() }
        }
      }
    }
    started.onExit().thenAccept { scope.launch { didExit(started, it.exitValue()) } }
  }

  private fun didBecomeReady() {
    if (_state.value == State.Running) return
    _state.value = State.Running
    onEvent(Event.Started(restarts))
  }

  private fun didExit(exited: Process, code: Int) {
    if (process !== exited) return
    process = null
    if (stopping) {
      _state.value = State.Stopped
      return
    }
    if (code == EXIT_LOCKED) {
      HostLock.read(configuration.home)?.let { holder -> return if (canAttach(holder)) attach(holder) else lock(holder) }
    }
    val now = TimeSource.Monotonic.markNow()
    while (crashes.isNotEmpty() && crashes.first().elapsedNow() > CRASH_WINDOW) crashes.removeFirst()
    crashes.addLast(now)
    restarts += 1
    onEvent(Event.Crashed(code, restarts))
    if (crashes.size >= MAX_CRASHES) {
      onEvent(Event.GaveUp(crashes.size))
      _state.value = State.Failed("The Argus host keeps crashing. Its log is at ${configuration.logFile.path}.")
      return
    }
    _state.value = State.Restarting(restarts)
    scope.launch {
      delay(restartDelay(crashes.size))
      launch()
    }
  }

  companion object {
    /** The host's exit code when someone else holds the lock. */
    const val EXIT_LOCKED = 75
    const val MAX_CRASHES = 5
    const val READY_LINE = "UI socket: "
    val CRASH_WINDOW = 120.seconds
    const val MAX_LOG_BYTES = 10L * 1024 * 1024
    val WATCH_INTERVAL = 750.milliseconds
    /** What `--desktop` records in `host.lock`: "mac" today, "desktop" once the host tells them apart. */
    val OWN_LOCK_OWNERS = setOf("mac", "desktop")

    /** 0.5 s, doubling per recent crash, capped at 8 s. */
    fun restartDelay(recentCrashes: Int): Duration = (500L shl minOf(recentCrashes - 1, 4).coerceAtLeast(0)).milliseconds

    /** Pipe names compare case-insensitively; socket files by their resolved path. */
    fun sameSocket(a: String, b: String): Boolean =
      if (LocalSockets.isPipe(a) || LocalSockets.isPipe(b)) a.equals(b, ignoreCase = true)
      else runCatching { File(a).canonicalPath == File(b).canonicalPath }.getOrDefault(a == b)
  }
}
