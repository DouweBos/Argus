package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.ui.web.WebEngine
import java.io.File

/** The runtime panel's process-wide pieces: where the web engine installs, and tearing it down on quit. */
object RuntimeSetup {
  fun install() {
    WebEngine.installDir = File(DesktopConfig.cacheDir(), "web-engine")
    WebEngine.onInstalled = { downloaded, failed -> DesktopTelemetry.capture(DesktopTelemetryEvent.WebEngineReady(downloaded, success = !failed)) }
  }

  fun shutdown() {
    WebEngine.shutdown()
  }
}
