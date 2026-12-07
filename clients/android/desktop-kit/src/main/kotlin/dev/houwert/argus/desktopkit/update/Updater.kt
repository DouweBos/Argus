package dev.houwert.argus.desktopkit.update

import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.desktopkit.platform.WindowsApi
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The direct-download builds' updater: reads the channel's feed, downloads this install's package,
 * checks its SHA-256 and installs it. Store installs, dev builds and macOS never run it.
 */
class Updater(
  private val scope: CoroutineScope,
  private val currentVersion: String,
  private val currentBuild: Int,
  /** The channel's feed, [UpdateFeed.url]. */
  private val feedUrl: String,
  /** Names the downloaded package: `Argus-0.86.0.msi`. */
  private val appName: String,
  /** Null when this install doesn't update itself; usually [installKind]. */
  private val kind: PackageKind?,
  private val downloads: File = File(System.getProperty("java.io.tmpdir"), "${appName.lowercase()}-updates"),
  private val arch: CpuArch = CpuArch.current,
  /** Quits the app so the installer can replace it. */
  var quit: () -> Unit = {},
) {
  sealed interface State {
    data object Off : State
    data object UpToDate : State
    data class Available(val feed: UpdateFeed, val pkg: UpdatePackage) : State
    data class Downloading(val feed: UpdateFeed) : State
    data class Failed(val message: String) : State
  }

  private val _state = MutableStateFlow<State>(if (kind == null) State.Off else State.UpToDate)
  val state: StateFlow<State> = _state.asStateFlow()
  private val http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).connectTimeout(Duration.ofSeconds(15)).build()
  private var poll: Job? = null

  /** Checks now, then every few hours. */
  fun start() {
    if (kind == null || poll != null) return
    poll = scope.launch {
      while (isActive) {
        check()
        delay(CHECK_INTERVAL)
      }
    }
  }

  suspend fun check() {
    val kind = kind ?: return
    if (_state.value is State.Downloading) return
    val feed = withContext(Dispatchers.IO) {
      runCatching {
        val response = http.send(HttpRequest.newBuilder(URI(feedUrl)).timeout(Duration.ofSeconds(30)).build(), HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() == 200) UpdateFeed.parse(response.body()) else null
      }.getOrNull()
    } ?: return
    val pkg = feed.packageFor(kind, arch)
    _state.value = if (pkg != null && feed.isNewerThan(currentVersion, currentBuild)) State.Available(feed, pkg) else State.UpToDate
  }

  /** Download, verify, install; the app quits for an MSI or AppImage. */
  fun install() {
    val available = _state.value as? State.Available ?: return
    val kind = kind ?: return
    _state.value = State.Downloading(available.feed)
    scope.launch {
      val result = withContext(Dispatchers.IO) { runCatching { download(available.pkg, kind, available.feed.version) } }
      val file = result.getOrElse {
        _state.value = State.Failed(it.message ?: "The update didn't download.")
        return@launch
      }
      val launched = withContext(Dispatchers.IO) { runCatching { launchInstaller(kind, file) } }
      launched.exceptionOrNull()?.let {
        _state.value = State.Failed(it.message ?: "The update didn't install.")
        return@launch
      }
      if (kind == PackageKind.Deb) _state.value = State.UpToDate else quit()
    }
  }

  private fun download(pkg: UpdatePackage, kind: PackageKind, version: String): File {
    downloads.mkdirs()
    val target = File(downloads, "$appName-$version.${kind.key}")
    val partial = File(downloads, target.name + ".part")
    val response = http.send(HttpRequest.newBuilder(URI(pkg.url)).build(), HttpResponse.BodyHandlers.ofFile(partial.toPath()))
    if (response.statusCode() != 200) throw IllegalStateException("The update server answered ${response.statusCode()}.")
    if (!sha256(partial).equals(pkg.sha256, ignoreCase = true)) {
      partial.delete()
      throw IllegalStateException("The update's checksum didn't match, so it wasn't installed.")
    }
    Files.move(partial.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
    return target
  }

  private fun launchInstaller(kind: PackageKind, file: File) {
    when (kind) {
      // Passive: a progress bar, no questions; it waits for this app to quit before replacing it.
      PackageKind.Msi -> ProcessBuilder("msiexec", "/i", file.path, "/passive").start()
      PackageKind.AppImage -> {
        val current = File(System.getenv("APPIMAGE") ?: throw IllegalStateException("Not running from an AppImage."))
        val staged = File(current.parentFile, ".${current.name}.new")
        file.copyTo(staged, overwrite = true)
        staged.setExecutable(true)
        Files.move(staged.toPath(), current.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        ProcessBuilder(current.path).start()
      }
      PackageKind.Deb -> DesktopShell.openPath(file.path)
    }
  }

  companion object {
    val CHECK_INTERVAL = 6.hours

    fun sha256(file: File): String {
      val digest = MessageDigest.getInstance("SHA-256")
      file.inputStream().use { input ->
        val buffer = ByteArray(1 shl 16)
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          digest.update(buffer, 0, n)
        }
      }
      return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /** The package this install came from; null for the Store, dev builds and anything else. */
    fun installKind(
      os: DesktopShell.Os = DesktopShell.os,
      dev: Boolean,
      appImage: String? = System.getenv("APPIMAGE"),
      storeInstall: () -> Boolean = { WindowsApi.hasPackageIdentity },
    ): PackageKind? = when {
      dev -> null
      os == DesktopShell.Os.Windows -> if (storeInstall()) null else PackageKind.Msi
      os == DesktopShell.Os.Linux -> if (!appImage.isNullOrBlank()) PackageKind.AppImage else PackageKind.Deb
      else -> null
    }
  }
}
