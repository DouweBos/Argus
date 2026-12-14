package dev.houwert.argus.desktop

import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.shell.PanelTabRef

/**
 * Dev builds only: puts the window in a state from the environment, to look at it without
 * clicking. `ARGUS_DEV_PROJECT` registers a repository, `ARGUS_DEV_ROUTE` opens a path (`first-session`
 * for the first project's first session), `ARGUS_DEV_PANEL` opens a runtime tab, `ARGUS_DEV_PALETTE` the palette, `ARGUS_DEV_SETTINGS` a
 * Settings page, `ARGUS_DEV_THEME` sets the theme (on the dev home only) and `ARGUS_DEV_HIDE_PANEL=1` hides the side panel.
 */
object DevDriver {
  suspend fun connected(model: DesktopModel, env: Map<String, String> = System.getenv()) {
    env["ARGUS_DEV_PROJECT"]?.let { path -> model.addProject(path)?.let { println("[dev] add project: $it") } }
    when (val route = env["ARGUS_DEV_ROUTE"]) {
      null -> Unit
      "first-session" -> {
        val repo = model.host.projects.value.firstOrNull()?.repoRoot
        model.host.sessionsByRepo.value[repo]?.firstOrNull()?.let { model.navigate(ArgusRoute.Session(it.id)) }
      }
      else -> ArgusRoute.parse(route)?.let(model::navigate)
    }
    env["ARGUS_DEV_PANEL"]?.let { model.panels.open(model.panelSession, PanelTabRef(it)) }
    if (env["ARGUS_DEV_PALETTE"] == "1") model.paletteShown.value = true
    if (env["ARGUS_DEV_HIDE_PANEL"] == "1" && model.panels.state(model.panelSession).open) model.togglePanel()
    env["ARGUS_DEV_THEME"]?.let { model.appSettings.update(dev.houwert.argus.kit.protocol.generated.AppSettings(theme = dev.houwert.argus.kit.protocol.generated.AppSettingsTheme(it))) }
    env["ARGUS_DEV_PROJECT_SETTINGS"]?.let { model.host.projects.value.firstOrNull()?.let { p -> model.navigate(ArgusRoute.ProjectSettings(p.repoRoot)) } }
    env["ARGUS_DEV_SETTINGS"]?.let { model.navigate(ArgusRoute.Settings(it.ifEmpty { null })) }
    env["ARGUS_DEV_NEW_SESSION"]?.let { model.showNewSession(it.ifEmpty { null }) }
  }
}
