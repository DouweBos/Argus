package dev.houwert.argus.desktopkit.host

/** What differs between the hosts an app can bundle: how it is named, started and found ready. */
data class HostProfile(
  /** "the Argus host", in status and failure messages. */
  val displayName: String,
  /** The variable the host reads its home from (`ARGUS_HOME`). */
  val homeVariable: String,
  /** The variable the host reads its resources folder from (`ARGUS_RESOURCES`). */
  val resourcesVariable: String,
  /** Before the script, e.g. a larger heap. */
  val nodeArguments: List<String> = emptyList(),
  /** After the script, before the kit's own `--ui-socket` and `--owner-pid`. */
  val hostArguments: List<String> = emptyList(),
  /** `owner` values in `host.lock` this app writes, so an orphan of a previous run is stopped. */
  val lockOwners: Set<String> = emptySet(),
  /** The output line that means the UI socket is listening. */
  val readyLine: String = "UI socket: ",
)
