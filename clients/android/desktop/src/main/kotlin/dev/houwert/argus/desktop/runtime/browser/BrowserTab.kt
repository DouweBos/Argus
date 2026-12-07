package dev.houwert.argus.desktop.runtime.browser

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktopkit.browser.BrowserTab

/** The runtime panel's browser, started from the session's project's `.argus.json`. */
@Composable
fun BrowserTab(scope: RuntimeTabScope) {
  val host = scope.context.host
  val services = remember(host) { RuntimeServices.of(host) }
  val repoRoot = scope.sessionId?.let(services::session)?.repoRoot
  val configs by services.terminals.configByRepo.collectAsState()
  BrowserTab(
    host = host,
    sessionId = scope.sessionId ?: "global",
    state = services.browser,
    streams = services.streams,
    project = repoRoot?.let { configs[it] }?.let(RuntimeServices::browserProject),
    loadProject = { services.loadBrowserProject(repoRoot) },
    fallbackUrl = DesktopConfig.BROWSER_FALLBACK_URL,
    onDevToolsOpened = { DesktopTelemetry.capture(DesktopTelemetryEvent.DevToolsOpened) },
  )
}
