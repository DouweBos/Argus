package dev.houwert.argus.core.stores

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.projects.reorderFolder
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.ProjectColor
import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.ProjectFolderIcon
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import kotlinx.coroutines.flow.update

// Sidebar project folders live on the host, which also captures their telemetry; `projects.changed` brings other clients' edits.

/** Makes a folder at the end of the sidebar, moving [moving] (a repo root) into it when given. */
suspend fun HostStore.createProjectFolder(name: String, moving: String? = null): ProjectFolder? {
  if (name.isBlank()) return null
  val backend = backend ?: return null
  val folder = try {
    backend.request(Methods.ProjectsCreateFolder, MethodsTypes.ProjectsCreateFolderParams(name.trim())).folder
  } catch (e: Exception) {
    report(e)
    return null
  }
  _projectFolders.update { it + folder }
  if (moving != null) moveProjectToFolder(moving, folder.id) else refreshProjects()
  return folder
}

suspend fun HostStore.renameProjectFolder(folderId: String, name: String) {
  val trimmed = name.trim()
  if (trimmed.isEmpty()) return
  folderRequest { backend ->
    backend.request(Methods.ProjectsRenameFolder, MethodsTypes.ProjectsRenameFolderParams(folderId, trimmed))
    _projectFolders.update { list -> list.map { if (it.id == folderId) it.copy(name = trimmed) else it } }
  }
}

/** Drops the folder; its projects go back to the top level, none is removed. */
suspend fun HostStore.deleteProjectFolder(folderId: String) {
  folderRequest { backend ->
    backend.request(Methods.ProjectsDeleteFolder, MethodsTypes.ProjectsDeleteFolderParams(folderId))
    _projectFolders.update { list -> list.filterNot { it.id == folderId } }
    _projects.update { list -> list.map { if (it.folderId == folderId) it.copy(folderId = null) else it } }
  }
}

/** Puts the project at the end of [folderId], or back at the top level when null. */
suspend fun HostStore.moveProjectToFolder(repoRoot: String, folderId: String?) {
  folderRequest { backend ->
    backend.request(Methods.ProjectsMoveToFolder, MethodsTypes.ProjectsMoveToFolderParams(repoRoot, folderId))
    _projects.update { list ->
      val moved = list.firstOrNull { it.repoRoot == repoRoot }?.copy(folderId = folderId) ?: return@update list
      list.filterNot { it.repoRoot == repoRoot } + moved
    }
  }
}

/** Puts the project into [folderId] (null: the top level) just before [beforeRepoRoot], or last there when null. */
suspend fun HostStore.reorderProject(repoRoot: String, folderId: String?, beforeRepoRoot: String?) {
  if (repoRoot == beforeRepoRoot) return
  _projects.update { reorderedProjects(it, repoRoot, folderId, beforeRepoRoot) }
  folderRequest { backend ->
    backend.request(Methods.ProjectsReorder, MethodsTypes.ProjectsReorderParams(repoRoot, folderId, beforeRepoRoot))
  }
}

/** The list with [repoRoot] moved into [folderId] before [beforeRepoRoot], or after that folder's last project; the host's rule. */
internal fun reorderedProjects(
  list: List<RemoteProject>,
  repoRoot: String,
  folderId: String?,
  beforeRepoRoot: String?,
): List<RemoteProject> {
  val moved = list.firstOrNull { it.repoRoot == repoRoot }?.copy(folderId = folderId) ?: return list
  val rest = list.filterNot { it.repoRoot == repoRoot }
  val before = rest.indexOfFirst { it.repoRoot == beforeRepoRoot && it.folderId == folderId }
  val at = if (before >= 0) before else rest.indexOfLast { it.folderId == folderId } + 1
  return rest.take(at) + moved + rest.drop(at)
}

/** Moves the folder just before [beforeFolderId], or last when null; nothing is sent when it is already there. */
suspend fun HostStore.reorderProjectFolder(folderId: String, beforeFolderId: String?) {
  val reordered = reorderFolder(_projectFolders.value, folderId, beforeFolderId) ?: return
  _projectFolders.value = reordered
  folderRequest { backend ->
    backend.request(Methods.ProjectsReorderFolder, MethodsTypes.ProjectsReorderFolderParams(folderId, beforeFolderId))
  }
}

/** A folder's colour and icon; null keeps the default look. */
suspend fun HostStore.setProjectFolderAppearance(folderId: String, color: ProjectColor?, icon: ProjectFolderIcon?) {
  _projectFolders.update { list -> list.map { if (it.id == folderId) it.copy(color = color, icon = icon) else it } }
  folderRequest { backend ->
    backend.request(Methods.ProjectsSetFolderAppearance, MethodsTypes.ProjectsSetFolderAppearanceParams(folderId, color, icon))
  }
}

/** A project's badge colour; null goes back to the one its path picks. */
suspend fun HostStore.setProjectColor(repoRoot: String, color: ProjectColor?) {
  _projects.update { list -> list.map { if (it.repoRoot == repoRoot) it.copy(color = color) else it } }
  folderRequest { backend ->
    backend.request(Methods.ProjectsSetColor, MethodsTypes.ProjectsSetColorParams(repoRoot, color))
  }
}

private suspend fun HostStore.folderRequest(body: suspend (HostBackend) -> Unit) {
  val backend = backend ?: return
  try {
    body(backend)
  } catch (e: Exception) {
    report(e)
    return
  }
  refreshProjects()
}
