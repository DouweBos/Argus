package dev.houwert.argus.desktop.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import dev.houwert.argus.core.projects.ProjectFolderLayout
import dev.houwert.argus.core.sessions.SessionActivity
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.MergeStrategy
import dev.houwert.argus.core.stores.deleteSession
import dev.houwert.argus.core.stores.mergeIntoBase
import dev.houwert.argus.core.stores.createProjectFolder
import dev.houwert.argus.core.stores.deleteProjectFolder
import dev.houwert.argus.core.stores.removeProject
import dev.houwert.argus.core.stores.renameProjectFolder
import dev.houwert.argus.core.stores.renameSession
import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.TextPromptDialog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** A question the sidebar asks before acting on a session or project. */
sealed interface SidebarPrompt {
  data class Rename(val session: RemoteSession) : SidebarPrompt
  data class Merge(val session: RemoteSession) : SidebarPrompt
  data class Delete(val session: RemoteSession) : SidebarPrompt
  data class RemoveProject(val project: RemoteProject) : SidebarPrompt
  /** A new folder inside [parentId] (null: the top level), taking [moving] straight in when made from a project's menu. */
  data class NewFolder(val moving: RemoteProject? = null, val parentId: String? = null) : SidebarPrompt
  data class RenameFolder(val folder: ProjectFolder) : SidebarPrompt
  /** [nested]: the folder sits in another, which takes its contents. */
  data class DeleteFolder(val folder: ProjectFolder, val projectCount: Int, val folderCount: Int = 0, val nested: Boolean = false) : SidebarPrompt
}

/**
 * The dialog for [prompt]; [deleted] runs once a session is gone, to drop it from the history.
 * Folder edits run in [work], which outlives the dialog.
 */
@Composable
fun SidebarPromptDialog(host: HostStore, prompt: SidebarPrompt, work: CoroutineScope, deleted: (String) -> Unit, onDismiss: () -> Unit) {
  val scope = rememberCoroutineScope()
  when (prompt) {
    is SidebarPrompt.Rename -> TextPromptDialog(
      title = "Rename Session",
      initial = SessionActivity.title(prompt.session),
      confirmLabel = "Rename",
      onConfirm = { name -> scope.launch { host.renameSession(prompt.session.id, prompt.session.repoRoot, name.trim()) } },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.Merge -> ConfirmDialog(
      title = "Merge ${prompt.session.branch}?",
      confirmLabel = "Merge",
      message = "Its commits land on ${prompt.session.baseBranch ?: "the base branch"}, squashed into one.",
      onConfirm = { scope.launch { host.mergeIntoBase(prompt.session.id, MergeStrategy.Squash) } },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.Delete -> ConfirmDialog(
      title = "Delete ${SessionActivity.title(prompt.session)}?",
      confirmLabel = "Delete",
      message = "Its agents and terminals stop, and its worktree and branch are removed.",
      destructive = true,
      onConfirm = {
        scope.launch {
          host.deleteSession(prompt.session.id, prompt.session.repoRoot, deleteBranch = true)
          deleted(prompt.session.id)
        }
      },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.RemoveProject -> ConfirmDialog(
      title = "Remove ${prompt.project.name}?",
      confirmLabel = "Remove",
      message = "Its agents and terminals stop. The repository and its worktrees stay on disk, and you can add it again later.",
      destructive = true,
      onConfirm = { scope.launch { host.removeProject(prompt.project.repoRoot) } },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.NewFolder -> TextPromptDialog(
      title = "New Folder",
      initial = "",
      confirmLabel = "Create",
      onConfirm = { name -> work.launch { host.createProjectFolder(name, moving = prompt.moving?.repoRoot, parentId = prompt.parentId) } },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.RenameFolder -> TextPromptDialog(
      title = "Rename Folder",
      initial = prompt.folder.name,
      confirmLabel = "Rename",
      onConfirm = { name -> work.launch { host.renameProjectFolder(prompt.folder.id, name) } },
      onDismiss = onDismiss,
    )
    is SidebarPrompt.DeleteFolder -> ConfirmDialog(
      title = "Delete ${prompt.folder.name}?",
      confirmLabel = "Delete",
      message = ProjectFolderLayout.deleteMessage(prompt.projectCount, prompt.folderCount, prompt.nested),
      destructive = true,
      onConfirm = { work.launch { host.deleteProjectFolder(prompt.folder.id) } },
      onDismiss = onDismiss,
    )
  }
}
