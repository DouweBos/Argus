package dev.houwert.argus.desktopkit.host

import java.io.File
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** `<home>/host.lock`: who runs the host on a home, and the UI socket a second window may attach to. */
@Serializable
data class HostLockRecord(
  val pid: Long,
  @SerialName("owner_pid") val ownerPid: Long = pid,
  val owner: String = "cli",
  @SerialName("started_at") val startedAt: Long = 0,
  val socket: String? = null,
  val protocol: Int? = null,
) {
  val attachable: Boolean get() = socket != null && protocol == HostLock.UI_PROTOCOL
}

object HostLock {
  /** `LOCAL_UI_PROTOCOL` in remote-protocol. */
  const val UI_PROTOCOL = 1
  private val json = Json { ignoreUnknownKeys = true }

  fun file(home: File) = File(home, "host.lock")

  fun parse(raw: String): HostLockRecord? = runCatching { json.decodeFromString(HostLockRecord.serializer(), raw) }.getOrNull()

  fun isAlive(pid: Long): Boolean = pid > 0 && ProcessHandle.of(pid).map { it.isAlive }.orElse(false)

  /** The live holder, or null when the lock is free or stale. */
  fun read(home: File): HostLockRecord? {
    val raw = runCatching { file(home).readText() }.getOrNull() ?: return null
    return parse(raw)?.takeIf { isAlive(it.pid) }
  }

  /** The app holding it quits cleanly on a terminate request. */
  fun askToQuit(record: HostLockRecord) {
    ProcessHandle.of(record.ownerPid).ifPresent { it.destroy() }
  }

  suspend fun waitForRelease(home: File, timeout: Duration): Boolean =
    withTimeoutOrNull(timeout) {
      while (read(home) != null) delay(200.milliseconds)
      true
    } ?: false
}
