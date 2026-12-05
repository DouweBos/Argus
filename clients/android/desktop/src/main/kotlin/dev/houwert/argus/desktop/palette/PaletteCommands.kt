package dev.houwert.argus.desktop.palette

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.sessions.SessionActivity
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.shell.DesktopShortcut
import dev.houwert.argus.desktop.shell.PanelTabRef
import dev.houwert.argus.desktop.shell.SidebarDestination
import dev.houwert.argus.desktop.settings.DesktopSettingsPage
import dev.houwert.argus.ui.icons.Icon
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Everything the palette offers right now: commands, screens, then each project and session. */
object PaletteCommands {
  fun items(model: DesktopModel, scope: CoroutineScope): List<PaletteItem> = buildList {
    fun command(id: String, title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, hint: String? = null, run: () -> Unit) =
      add(PaletteItem(id, title, icon, PaletteItem.Kind.Command, hint = hint, run = run))
    val route = model.route.value
    command("new_session", "New Session", Icon.compose, DesktopShortcut.NewSession.hint) { model.showNewSession(null) }
    command("add_project", "Add Project", Icon.folder, DesktopShortcut.AddProject.hint) { scope.launch { model.chooseAndAddProject() } }
    command("clone", "Clone Repository", Icon.cloneRepository) { model.navigate(ArgusRoute.CloneRepository) }
    command("quick_run", "Quick Run", Icon.play) { model.navigate(ArgusRoute.QuickRun()) }
    command("side_panel", "Toggle Side Panel", Icon.sidePanel, DesktopShortcut.SidePanel.hint) { model.togglePanel() }
    for (tab in model.slots.runtimeTabs(route)) {
      command("tab_${tab.id}", "Open ${tab.title}", tab.icon) {
        model.openTab(PanelTabRef(tab.id, if (tab.multiple) PanelTabRef.FRESH + System.currentTimeMillis() else null))
      }
    }
    route.sessionId?.let { id -> model.host.session(id)?.let { session ->
      if (model.host.projects.value.any { it.repoRoot == session.repoRoot }) {
        command("project_settings", "Project Settings", Icon.gear) { model.navigate(ArgusRoute.ProjectSettings(session.repoRoot)) }
      }
    } }
    command("setup", "Set Up Argus", Icon.setup) { model.navigate(ArgusRoute.Onboarding) }
    for (page in DesktopSettingsPage.entries) {
      command("settings_${page.id}", "Settings: ${page.title}", page.icon, if (page == DesktopSettingsPage.General) DesktopShortcut.Settings.hint else null) {
        model.navigate(ArgusRoute.Settings(page.id))
      }
    }
    for (destination in SidebarDestination.primary + SidebarDestination.footer + notifications()) {
      add(PaletteItem("go_${destination.title}", destination.title, destination.icon, PaletteItem.Kind.Screen) { model.navigate(destination.route) })
    }
    for (project in model.host.projects.value) {
      add(
        PaletteItem("project_${project.repoRoot}", project.name, Icon.folder, PaletteItem.Kind.Project, subtitle = project.repoRoot) {
          model.host.sessionsByRepo.value[project.repoRoot]?.firstOrNull()?.let { model.navigate(ArgusRoute.Session(it.id)) }
        },
      )
    }
    val names = model.host.projects.value.associate { it.repoRoot to it.name }
    for (session in model.host.sessionsByRepo.value.values.flatten()) {
      add(
        PaletteItem("session_${session.id}", SessionActivity.title(session), Icon.branch, PaletteItem.Kind.Session, subtitle = names[session.repoRoot]) {
          model.navigate(ArgusRoute.Session(session.id))
        },
      )
    }
  }

  private fun notifications() = listOf(SidebarDestination("Notifications", Icon.notifications, ArgusRoute.Notifications) { it == ArgusRoute.Notifications })
}
