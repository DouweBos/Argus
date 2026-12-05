package dev.houwert.argus.desktop.code

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.shell.CenterView
import dev.houwert.argus.desktop.shell.DesktopSlots
import dev.houwert.argus.desktop.shell.RuntimeTab
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.ui.icons.Icon

object CodeTabs {
  const val FILES = "files"
}

/** The code editor: `/sessions/:id/code` in the center, the file tree beside it. */
fun DesktopSlots.registerCode() {
  register(
    CenterView("code", handles = { it is ArgusRoute.SessionCode }) { scope ->
      val route = scope.route as? ArgusRoute.SessionCode ?: return@CenterView
      CodePanel(scope.context.host, route, scope.context::navigate)
    },
  )
  register(RuntimeTab(CodeTabs.FILES, "Files", Icon.folder, order = 20) { scope -> FilesTab(scope) })
}

/** The session's files beside its agent; a file opens in the code panel. */
@Composable
private fun FilesTab(scope: RuntimeTabScope) {
  val sessionId = scope.sessionId ?: return
  val workspace = rememberCodeWorkspace(scope.context.host, sessionId)
  val selected = (scope.route as? ArgusRoute.SessionCode)?.filePath
  FileTreeView(workspace, selected, { path ->
    CodeWorkspaces.openSources[sessionId] = "tree"
    scope.context.navigate(ArgusRoute.SessionCode(sessionId, path))
  })
}
