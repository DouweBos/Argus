package dev.houwert.argus.desktopkit.update

import dev.houwert.argus.desktopkit.platform.DesktopShell
import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class UpdateFeedTest {
  private val hash = "a".repeat(64)
  private val sample = """
    {"version":"0.86.0","build":2042,"notes":"Fixes","future":1,"packages":{
      "msi":{"url":"https://argus.houwert.dev/updates/Argus-0.86.0-x64.msi","sha256":"$hash","size":123},
      "deb":{"url":"https://argus.houwert.dev/updates/argus_0.86.0_amd64.deb","sha256":"$hash"},
      "appimage":{"url":"http://insecure.example/Argus.AppImage","sha256":"$hash"},
      "msi-arm64":{"url":"https://argus.houwert.dev/updates/Argus-0.86.0-arm64.msi","sha256":"$hash","size":456}}}
  """.trimIndent()

  @Test fun readsTheFeed() {
    val feed = UpdateFeed.parse(sample)!!
    assertEquals("0.86.0", feed.version)
    assertEquals(2042, feed.build)
    assertEquals(123, feed.packageFor(PackageKind.Msi, CpuArch.X64)?.size)
    assertEquals(0, feed.packageFor(PackageKind.Deb, CpuArch.X64)?.size)
    // Only https, only with a whole checksum.
    assertNull(feed.packageFor(PackageKind.AppImage, CpuArch.X64))
    assertNull(UpdateFeed.parse("""{"version":"0.86.0","packages":{"msi":{"url":"https://x","sha256":"short"}}}""")!!.packageFor(PackageKind.Msi))
    assertNull(UpdateFeed.parse("""{"version":"not a version"}"""))
    assertNull(UpdateFeed.parse("<html>"))
    assertEquals("https://argus.houwert.dev/updates/desktop-beta.json", UpdateFeed.url("https://argus.houwert.dev/updates/", "beta"))
  }

  @Test fun picksThePackageForThisProcessor() {
    val feed = UpdateFeed.parse(sample)!!
    assertEquals(123, feed.packageFor(PackageKind.Msi, CpuArch.X64)?.size)
    assertEquals(456, feed.packageFor(PackageKind.Msi, CpuArch.Arm64)?.size)
    assertNull(feed.packageFor(PackageKind.Deb, CpuArch.Arm64))
    assertEquals(CpuArch.Arm64, CpuArch.of("aarch64"))
    assertEquals(CpuArch.X64, CpuArch.of("amd64"))
  }

  @Test fun offersOnlyNewerBuilds() {
    val feed = UpdateFeed.parse(sample)!!
    assertTrue(feed.isNewerThan("0.85.9", 9999))
    assertTrue(feed.isNewerThan("0.86.0", 2041))
    assertFalse(feed.isNewerThan("0.86.0", 2042))
    assertFalse(feed.isNewerThan("0.86.1", 1))
    assertFalse(feed.isNewerThan("1.0.0", 0))
  }

  @Test fun comparesVersionsNumerically() {
    assertTrue(AppVersion.compare("0.10.0", "0.9.9") > 0)
    assertTrue(AppVersion.compare("1.0", "0.99.99") > 0)
    assertEquals(0, AppVersion.compare("1.2", "1.2.0"))
    assertEquals(0, AppVersion.compare("v1.2.3", "1.2.3"))
    assertTrue(AppVersion.compare("1.2.3-beta.1", "1.2.3") < 0)
    assertTrue(AppVersion.compare("1.2.3-beta.10", "1.2.3-beta.9") > 0)
    assertTrue(AppVersion.compare("1.2.3-alpha.1", "1.2.3-beta.1") < 0)
    assertTrue(AppVersion.compare("garbage", "0.0.1") < 0)
  }

  @Test fun picksThePackageThisInstallCameFrom() {
    assertEquals(PackageKind.Msi, Updater.installKind(DesktopShell.Os.Windows, dev = false, appImage = null) { false })
    assertNull(Updater.installKind(DesktopShell.Os.Windows, dev = false, appImage = null) { true })
    assertEquals(PackageKind.AppImage, Updater.installKind(DesktopShell.Os.Linux, dev = false, appImage = "/opt/Argus.AppImage") { false })
    assertEquals(PackageKind.Deb, Updater.installKind(DesktopShell.Os.Linux, dev = false, appImage = null) { false })
    assertNull(Updater.installKind(DesktopShell.Os.Linux, dev = true, appImage = null) { false })
    assertNull(Updater.installKind(DesktopShell.Os.Mac, dev = false, appImage = null) { false })
  }

  @Test fun hashesFiles() {
    val file = Files.createTempFile("argus", ".bin").toFile()
    try {
      file.writeText("abc")
      assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", Updater.sha256(file))
    } finally {
      file.delete()
    }
  }
}
