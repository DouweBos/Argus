package dev.houwert.argus.desktop.window

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.window.FrameWindowScope
import androidx.compose.ui.window.MenuBar
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.shell.DesktopShortcut
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import kotlinx.coroutines.launch

/** The window's menus, each item with its [DesktopShortcut]. */
@Composable
fun FrameWindowScope.DesktopMenuBar(model: DesktopModel, quit: () -> Unit) {
  val scope = rememberCoroutineScope()
  MenuBar {
    Menu("File") {
      ShortcutItem(DesktopShortcut.NewSession) { model.showNewSession(null) }
      ShortcutItem(DesktopShortcut.AddProject) { scope.launch { model.chooseAndAddProject() } }
      Item("Clone Repository", onClick = { model.navigate(ArgusRoute.CloneRepository) })
      Separator()
      ShortcutItem(DesktopShortcut.Settings) { model.navigate(ArgusRoute.Settings()) }
      Separator()
      ShortcutItem(DesktopShortcut.Quit, quit)
    }
    Menu("View") {
      ShortcutItem(DesktopShortcut.Palette) { model.paletteShown.value = !model.paletteShown.value }
      ShortcutItem(DesktopShortcut.SidePanel) { model.togglePanel() }
    }
    Menu("Go") {
      ShortcutItem(DesktopShortcut.Back) { model.goBack() }
      ShortcutItem(DesktopShortcut.Forward) { model.goForward() }
      Separator()
      ShortcutItem(DesktopShortcut.Home) { model.navigate(ArgusRoute.Home) }
      ShortcutItem(DesktopShortcut.Inbox) { model.navigate(ArgusRoute.Inbox()) }
      ShortcutItem(DesktopShortcut.Agents) { model.navigate(ArgusRoute.Agents) }
      ShortcutItem(DesktopShortcut.Teammates) { model.navigate(ArgusRoute.Teammates) }
    }
    Menu("Help") {
      ShortcutItem(DesktopShortcut.Assistant) { model.askAssistant(null, AssistantSurface.shortcut) }
    }
  }
}

@Composable
private fun androidx.compose.ui.window.MenuScope.ShortcutItem(shortcut: DesktopShortcut, run: () -> Unit) =
  Item(shortcut.title, shortcut = shortcut.keyShortcut, onClick = run)
