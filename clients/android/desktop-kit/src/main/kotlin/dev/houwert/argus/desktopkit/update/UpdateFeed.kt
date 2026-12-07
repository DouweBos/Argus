package dev.houwert.argus.desktopkit.update

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** `<updates>/desktop-<channel>.json`, as `scripts/desktop/feed.ts` writes it; see docs/desktop-kit.md. */
@Serializable
data class UpdateFeed(
  val version: String,
  val build: Int = 0,
  val notes: String = "",
  val packages: Map<String, UpdatePackage> = emptyMap(),
) {
  fun packageFor(kind: PackageKind, arch: CpuArch = CpuArch.current): UpdatePackage? = packages[kind.feedKey(arch)]?.takeIf { it.url.startsWith("https://") && it.sha256.length == 64 }

  /** Newer than what runs: a higher version, or the same version with a higher build. */
  fun isNewerThan(version: String, build: Int): Boolean {
    val order = AppVersion.compare(this.version, version)
    return order > 0 || (order == 0 && this.build > build)
  }

  companion object {
    private val json = Json { ignoreUnknownKeys = true }

    fun parse(text: String): UpdateFeed? = runCatching { json.decodeFromString(serializer(), text) }.getOrNull()?.takeIf { AppVersion.parse(it.version) != null }

    /** [updates] is the folder the feeds and packages are served from, e.g. `https://argus.houwert.dev/updates`. */
    fun url(updates: String, channel: String) = "${updates.trimEnd('/')}/desktop-$channel.json"
  }
}

@Serializable
data class UpdatePackage(val url: String, val sha256: String, val size: Long = 0)

/** Which package replaces this install. */
enum class PackageKind(val key: String) {
  Msi("msi"), Deb("deb"), AppImage("appimage");

  /** x64 keeps the plain key so older installs read the feed unchanged; ARM64 is `<key>-arm64`. */
  fun feedKey(arch: CpuArch) = if (arch == CpuArch.X64) key else "$key-arm64"
}

/** The processor this app (its bundled JVM) runs on. */
enum class CpuArch {
  X64, Arm64;

  companion object {
    val current: CpuArch = of(System.getProperty("os.arch"))

    fun of(osArch: String?): CpuArch = if (osArch?.lowercase() in setOf("aarch64", "arm64")) Arm64 else X64
  }
}

/** `MAJOR.MINOR.PATCH[-pre.N]`, compared numerically; a pre-release sorts before its release. */
object AppVersion {
  data class Parsed(val numbers: List<Int>, val pre: List<String>)

  fun parse(raw: String): Parsed? {
    val (core, pre) = raw.trim().removePrefix("v").split('-', limit = 2).let { it[0] to it.getOrNull(1) }
    val numbers = core.split('.').map { it.toIntOrNull() ?: return null }
    if (numbers.isEmpty() || numbers.size > 3) return null
    return Parsed(numbers + List(3 - numbers.size) { 0 }, pre?.split('.') ?: emptyList())
  }

  fun compare(a: String, b: String): Int {
    val x = parse(a) ?: return -1
    val y = parse(b) ?: return 1
    for (i in 0 until 3) x.numbers[i].compareTo(y.numbers[i]).takeIf { it != 0 }?.let { return it }
    if (x.pre.isEmpty() || y.pre.isEmpty()) return y.pre.size.compareTo(x.pre.size).coerceIn(-1, 1)
    for (i in 0 until minOf(x.pre.size, y.pre.size)) {
      val p = x.pre[i]
      val q = y.pre[i]
      val order = if (p.toIntOrNull() != null && q.toIntOrNull() != null) p.toInt().compareTo(q.toInt()) else p.compareTo(q)
      if (order != 0) return order.coerceIn(-1, 1)
    }
    return x.pre.size.compareTo(y.pre.size)
  }
}
