package dev.houwert.argus.core.projects

import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.storage.PreferenceKey
import dev.houwert.argus.kit.storage.Preferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.builtins.SetSerializer
import kotlinx.serialization.builtins.serializer

/** One sidebar folder and the projects in it, in the host's order. */
data class ProjectFolderSection(val folder: ProjectFolder, val projects: List<RemoteProject>)

/** Where `projects.reorder` puts a project: into [folderId] (null: the top level), before [beforeRepoRoot] or last. */
data class ProjectPlacement(val folderId: String?, val beforeRepoRoot: String?)

/** The project list as the sidebar draws it: the folders in order, then the projects in none. */
data class ProjectFolderLayout(val folders: List<ProjectFolderSection>, val topLevel: List<RemoteProject>) {
  val isEmpty: Boolean get() = folders.isEmpty() && topLevel.isEmpty()

  /** One place up ([up]) or down among the projects beside it in its folder or the top level; null at that end. */
  fun shift(repoRoot: String, up: Boolean): ProjectPlacement? {
    val (folderId, siblings) = folders.firstOrNull { section -> section.projects.any { it.repoRoot == repoRoot } }
      ?.let { it.folder.id to it.projects } ?: (null to topLevel)
    val at = siblings.indexOfFirst { it.repoRoot == repoRoot }
    if (at < 0) return null
    return if (up) {
      siblings.getOrNull(at - 1)?.let { ProjectPlacement(folderId, it.repoRoot) }
    } else {
      if (at == siblings.lastIndex) null else ProjectPlacement(folderId, siblings.getOrNull(at + 2)?.repoRoot)
    }
  }

  companion object {
    /** The delete confirmation's message: what happens to the projects inside. */
    fun deleteMessage(projectCount: Int): String = when (projectCount) {
      0 -> "The folder is empty."
      1 -> "Its project moves back to the top level. No project is removed."
      else -> "Its $projectCount projects move back to the top level. No project is removed."
    }

    fun of(projects: List<RemoteProject>, folders: List<ProjectFolder>): ProjectFolderLayout {
      val known = folders.map { it.id }.toSet()
      val byFolder = projects.filter { it.folderId in known }.groupBy { it.folderId }
      // A project naming a folder the list doesn't have yet stays visible at the top level.
      return ProjectFolderLayout(
        folders.map { ProjectFolderSection(it, byFolder[it.id].orEmpty()) },
        projects.filter { it.folderId == null || it.folderId !in known },
      )
    }
  }
}

/** Which folders this device keeps shut: a view preference, never sent to the host. */
class CollapsedProjectFolders(private val preferences: Preferences?) {
  private val _ids = MutableStateFlow(preferences?.decode(PreferenceKey.COLLAPSED_PROJECT_FOLDERS, serializer) ?: emptySet())
  val ids: StateFlow<Set<String>> = _ids.asStateFlow()

  /** Flips [folderId] and answers whether it is now collapsed. */
  fun toggle(folderId: String): Boolean {
    val collapsed = folderId !in _ids.value
    _ids.value = if (collapsed) _ids.value + folderId else _ids.value - folderId
    preferences?.encode(_ids.value, serializer, PreferenceKey.COLLAPSED_PROJECT_FOLDERS)
    return collapsed
  }

  private companion object {
    val serializer = SetSerializer(String.serializer())
  }
}
