package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.shell.CenterView
import dev.houwert.argus.desktop.shell.DesktopSlots
import dev.houwert.argus.desktop.shell.RuntimeTab
import dev.houwert.argus.desktop.runtime.browser.BrowserTab
import dev.houwert.argus.desktop.runtime.devices.DeviceTab
import dev.houwert.argus.desktop.runtime.devices.DevicesCenter
import dev.houwert.argus.desktop.runtime.terminal.TerminalTab
import dev.houwert.argus.desktop.runtime.terminal.terminalTitle
import dev.houwert.argus.ui.icons.Icon

/** Ids other areas open these tabs by (`ShellContext.openRuntimeTab`). */
object RuntimeTabs {
  const val TERMINAL = "terminal"
  const val BROWSER = "browser"
  const val DEVICE = "device"
}

/** Terminals, the browser and devices: the runtime panel's tabs and the `/runtimes` and `/devices` screens. */
fun DesktopSlots.registerRuntime() {
  register(
    RuntimeTab(RuntimeTabs.BROWSER, "Browser", Icon.web, order = 0, available = { true }) { scope -> BrowserTab(scope) },
  )
  register(
    RuntimeTab(RuntimeTabs.TERMINAL, "Terminal", Icon.terminal, order = 10, multiple = true, instanceTitle = ::terminalTitle) { scope ->
      TerminalTab(scope)
    },
  )
  register(
    RuntimeTab(RuntimeTabs.DEVICE, "Device", Icon.devices, order = 50, available = { true }) { scope -> DeviceTab(scope) },
  )
  register(
    CenterView("runtime.screens", handles = { it == ArgusRoute.Runtimes || it.isDevices }) { scope ->
      if (scope.route == ArgusRoute.Runtimes) RuntimesScreen(scope.context) else DevicesCenter(scope.context.host, scope.route)
    },
  )
}
