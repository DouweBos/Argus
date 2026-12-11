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

/**
 * One sidebar folder: its subfolders, then its projects, in the host's order. [depth] is 1 at the top level;
 * [parentId] is the folder it sits in as drawn (null at the top level, or when its own one is unknown).
 */
data class ProjectFolderSection(
  val folder: ProjectFolder,
  val projects: List<RemoteProject>,
  val children: List<ProjectFolderSection> = emptyList(),
  val depth: Int = 1,
  val parentId: String? = null,
) {
  /** Projects here and in every subfolder. */
  val projectCount: Int get() = projects.size + children.sumOf { it.projectCount }

  /** This folder, then its subtree, depth-first. */
  fun walk(): List<ProjectFolderSection> = listOf(this) + children.flatMap { it.walk() }
}

/** Where `projects.reorder` puts a project: into [folderId] (null: the top level), before [beforeRepoRoot] or last. */
data class ProjectPlacement(val folderId: String?, val beforeRepoRoot: String?)

/** Where `projects.reorder_folder` puts a folder: into [parentId] (null: the top level), before [beforeFolderId] or last. */
data class FolderPlacement(val parentId: String?, val beforeFolderId: String?)

/** One line of the drawn tree. [depth] counts the folders it sits in: 0 at the top level. */
sealed interface ProjectFolderRow {
  data class Folder(val section: ProjectFolderSection, val collapsed: Boolean) : ProjectFolderRow
  data class Project(val project: RemoteProject, val depth: Int) : ProjectFolderRow
}

/** The project list as the sidebar draws it: the top-level folders (each a tree), then the projects in none. */
data class ProjectFolderLayout(val folders: List<ProjectFolderSection>, val topLevel: List<RemoteProject>) {
  val isEmpty: Boolean get() = folders.isEmpty() && topLevel.isEmpty()

  /** Every folder, depth-first. */
  val allFolders: List<ProjectFolderSection> by lazy { folders.flatMap { it.walk() } }

  /** The folder list with each parent as drawn, so the tree helpers agree with what shows. */
  val tree: List<ProjectFolder> by lazy { allFolders.map { it.folder.copy(parentId = it.parentId) } }

  fun section(folderId: String): ProjectFolderSection? = allFolders.firstOrNull { it.folder.id == folderId }

  /** The rows to draw, depth-first with subfolders before projects; a collapsed folder hides its whole subtree. */
  fun rows(collapsed: Set<String>): List<ProjectFolderRow> {
    val out = mutableListOf<ProjectFolderRow>()
    fun add(section: ProjectFolderSection) {
      val shut = section.folder.id in collapsed
      out += ProjectFolderRow.Folder(section, shut)
      if (shut) return
      section.children.forEach(::add)
      section.projects.forEach { out += ProjectFolderRow.Project(it, section.depth) }
    }
    folders.forEach(::add)
    topLevel.forEach { out += ProjectFolderRow.Project(it, 0) }
    return out
  }

  /** One place up ([up]) or down among the projects beside it in its folder or the top level; null at that end. */
  fun shift(repoRoot: String, up: Boolean): ProjectPlacement? {
    val (folderId, siblings) = allFolders.firstOrNull { section -> section.projects.any { it.repoRoot == repoRoot } }
      ?.let { it.folder.id to it.projects } ?: (null to topLevel)
    val at = siblings.indexOfFirst { it.repoRoot == repoRoot }
    if (at < 0) return null
    return if (up) {
      siblings.getOrNull(at - 1)?.let { ProjectPlacement(folderId, it.repoRoot) }
    } else {
      if (at == siblings.lastIndex) null else ProjectPlacement(folderId, siblings.getOrNull(at + 2)?.repoRoot)
    }
  }

  /** One place up ([up]) or down among the folders beside it in its parent; null at that end. */
  fun shiftFolder(folderId: String, up: Boolean): FolderPlacement? {
    val section = section(folderId) ?: return null
    val siblings = siblingsOf(section).map { it.folder.id }
    val at = siblings.indexOf(folderId)
    return if (up) {
      siblings.getOrNull(at - 1)?.let { FolderPlacement(section.parentId, it) }
    } else {
      if (at == siblings.lastIndex) null else FolderPlacement(section.parentId, siblings.getOrNull(at + 2))
    }
  }

  /** The folders beside [section] in its parent (or the top level), itself included. */
  fun siblingsOf(section: ProjectFolderSection): List<ProjectFolderSection> =
    section.parentId?.let { section(it)?.children } ?: folders

  /** Whether a new folder fits inside [folderId] without passing the depth limit. */
  fun canCreateInside(folderId: String): Boolean = canNest(tree, null, folderId)

  /** The folders [folderId] may move into, depth-first: never itself, its own subtree, its current parent or too deep. */
  fun moveTargets(folderId: String): List<ProjectFolderSection> {
    val current = section(folderId)?.parentId
    return allFolders.filter { it.folder.id != current && canNest(tree, folderId, it.folder.id) }
  }

  companion object {
    /** The delete confirmation's message: where the projects and subfolders inside go. */
    fun deleteMessage(projectCount: Int, folderCount: Int = 0, nested: Boolean = false): String {
      val parts = listOfNotNull(
        when (projectCount) { 0 -> null; 1 -> "project"; else -> "$projectCount projects" },
        when (folderCount) { 0 -> null; 1 -> "subfolder"; else -> "$folderCount subfolders" },
      )
      if (parts.isEmpty()) return "The folder is empty."
      val verb = if (projectCount + folderCount == 1) "moves" else "move"
      val to = if (nested) "up into the folder around it" else "back to the top level"
      return "Its ${parts.joinToString(" and ")} $verb $to. No project is removed."
    }

    fun of(projects: List<RemoteProject>, folders: List<ProjectFolder>): ProjectFolderLayout {
      val known = folders.map { it.id }.toSet()
      val byFolder = projects.filter { it.folderId in known }.groupBy { it.folderId }
      val byParent = folders.groupBy { folder -> folder.parentId?.takeIf { it in known && it != folder.id } }
      val placed = mutableSetOf<String>()
      fun build(folder: ProjectFolder, parentId: String?, depth: Int): ProjectFolderSection {
        placed += folder.id
        val children = mutableListOf<ProjectFolderSection>()
        for (child in byParent[folder.id].orEmpty()) if (child.id !in placed) children += build(child, folder.id, depth + 1)
        return ProjectFolderSection(folder, byFolder[folder.id].orEmpty(), children, depth, parentId)
      }
      val roots = mutableListOf<ProjectFolderSection>()
      for (folder in byParent[null].orEmpty()) roots += build(folder, null, 1)
      // A cycle no top-level folder reaches: its first folder shows at the top level, so nothing vanishes.
      for (folder in folders) if (folder.id !in placed) roots += build(folder, null, 1)
      // A project naming a folder the list doesn't have yet stays visible at the top level.
      return ProjectFolderLayout(roots, projects.filter { it.folderId == null || it.folderId !in known })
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
