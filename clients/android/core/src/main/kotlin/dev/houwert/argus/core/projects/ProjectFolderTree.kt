package dev.houwert.argus.core.projects

import dev.houwert.argus.kit.protocol.generated.ProjectFolder
import dev.houwert.argus.kit.protocol.generated.RemoteProject

/** How deep folders nest: a top-level folder is depth 1. The host refuses anything deeper. */
const val PROJECT_FOLDER_MAX_DEPTH = 4

// Pure helpers over the host's folder list, where `parentId` makes a tree; all cycle-safe, like the host's.

/** The folder's parent, null at the top level or when it names a folder the list lacks. */
fun parentOf(folders: List<ProjectFolder>, id: String): String? =
  folders.firstOrNull { it.id == id }?.parentId?.takeIf { parent -> folders.any { it.id == parent } }

/** 1 for a top-level folder. */
fun depthOf(folders: List<ProjectFolder>, id: String): Int {
  val seen = mutableSetOf<String>()
  var at: String? = id
  while (at != null && seen.add(at)) at = parentOf(folders, at)
  return seen.size
}

/** Levels in the folder and its subfolders: 1 for a folder with none. */
fun heightOf(folders: List<ProjectFolder>, id: String, seen: Set<String> = emptySet()): Int {
  if (id in seen) return 0
  val children = folders.filter { it.parentId == id }
  return 1 + (children.maxOfOrNull { heightOf(folders, it.id, seen + id) } ?: 0)
}

/** Whether [id] is [ancestor] or somewhere inside it. */
fun isWithin(folders: List<ProjectFolder>, id: String, ancestor: String): Boolean {
  val seen = mutableSetOf<String>()
  var at: String? = id
  while (at != null && seen.add(at)) {
    if (at == ancestor) return true
    at = parentOf(folders, at)
  }
  return false
}

/** Whether [moving] (null: a new folder) may go inside [into] (null: the top level): no cycle, no deeper than the limit. */
fun canNest(folders: List<ProjectFolder>, moving: String?, into: String?): Boolean {
  if (into == null) return true
  if (folders.none { it.id == into }) return false
  if (moving != null && isWithin(folders, into, moving)) return false
  val height = if (moving == null) 1 else heightOf(folders, moving)
  return depthOf(folders, into) + height <= PROJECT_FOLDER_MAX_DEPTH
}

/**
 * [folders] with [moving] inside [parentId] (null: the top level), just before [before] when that is a sibling there,
 * else last there; the host's rule. Null when [moving] is unknown, the nesting is refused, or nothing would change.
 */
fun reorderFolder(folders: List<ProjectFolder>, moving: String, parentId: String?, before: String?): List<ProjectFolder>? {
  if (moving == before) return null
  val folder = folders.firstOrNull { it.id == moving } ?: return null
  if (!canNest(folders, moving, parentId)) return null
  val rest = folders.filterNot { it.id == moving }
  val at = rest.indexOfFirst { it.id == before && it.parentId == parentId }.takeIf { it >= 0 } ?: rest.size
  val result = rest.take(at) + folder.copy(parentId = parentId) + rest.drop(at)
  return result.takeIf { it != folders }
}

/** The folders once [id] is deleted: its subfolders move up to its parent, in its place among the siblings. */
fun foldersAfterDeleting(folders: List<ProjectFolder>, id: String): List<ProjectFolder> {
  val parent = folders.firstOrNull { it.id == id }?.parentId
  return folders.flatMap { folder ->
    when {
      folder.id == id -> folders.filter { it.parentId == id }.map { it.copy(parentId = parent) }
      folder.parentId == id -> emptyList()
      else -> listOf(folder)
    }
  }
}

/** The projects once folder [id] (inside [parentId]) is deleted: its own move up into [parentId]. */
fun projectsAfterDeleting(projects: List<RemoteProject>, id: String, parentId: String?): List<RemoteProject> =
  projects.map { if (it.folderId == id) it.copy(folderId = parentId) else it }
