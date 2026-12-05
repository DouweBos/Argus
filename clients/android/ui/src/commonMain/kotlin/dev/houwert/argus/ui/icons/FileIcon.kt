package dev.houwert.argus.ui.icons

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Picks a Material Icon Theme icon for a path the way VS Code does: exact file name, then each
 * dotted suffix longest first (`test.tsx` before `tsx`), then the generic file. Folders go by
 * name, `-open` when expanded. The tables are `assets/FileIcons.json`, shared with ArgusUI.
 */
object FileIcon {
  const val FILE = "file"
  const val FOLDER = "folder"

  class Lookup(
    val fileNames: Map<String, String> = emptyMap(),
    val fileExtensions: Map<String, String> = emptyMap(),
    val folderNames: Map<String, String> = emptyMap(),
    val folderExtensions: Map<String, String> = emptyMap(),
  ) {
    companion object {
      fun parse(json: String): Lookup {
        val root = Json.parseToJsonElement(json).jsonObject
        fun table(key: String) =
          (root[key] as? JsonObject)?.mapValues { it.value.jsonPrimitive.content } ?: emptyMap()
        return Lookup(table("fileNames"), table("fileExtensions"), table("folderNames"), table("folderExtensions"))
      }
    }
  }

  @Volatile private var cached: Lookup? = null

  /** The tables, read once from wherever the platform bundles `FileIcons.json`. */
  fun lookup(read: () -> String?): Lookup =
    cached
      ?: runCatching { read()?.let(Lookup::parse) }.getOrNull()
        .let { it ?: Lookup() }
        .also { cached = it }

  /** The icon name for `path`; its last component decides, case-insensitively. */
  fun name(path: String, isDirectory: Boolean = false, isExpanded: Boolean = false, lookup: Lookup): String {
    val base = path.split('/').lastOrNull { it.isNotEmpty() }?.lowercase() ?: path.lowercase()
    if (isDirectory) {
      val icon = lookup.folderNames[base] ?: suffixes(base).firstNotNullOfOrNull { lookup.folderExtensions[it] } ?: FOLDER
      return if (isExpanded) "$icon-open" else icon
    }
    lookup.fileNames[base]?.let { return it }
    return suffixes(base).firstNotNullOfOrNull { lookup.fileExtensions[it] } ?: FILE
  }

  /** Every icon the resolver can return. */
  fun allNames(lookup: Lookup): List<String> {
    val files = (lookup.fileNames.values + lookup.fileExtensions.values + FILE).toSortedSet()
    val folders = (lookup.folderNames.values + lookup.folderExtensions.values + FOLDER).toSortedSet()
    return files.toList() + folders.flatMap { listOf(it, "$it-open") }
  }

  /** `a.test.tsx` → `["test.tsx", "tsx"]`; a dotfile's own name counts (`.env` → `["env"]`). */
  fun suffixes(name: String): List<String> {
    val out = mutableListOf<String>()
    var rest = name
    while (true) {
      val dot = rest.indexOf('.')
      if (dot < 0) break
      rest = rest.substring(dot + 1)
      if (rest.isNotEmpty()) out += rest
    }
    return out
  }

}
