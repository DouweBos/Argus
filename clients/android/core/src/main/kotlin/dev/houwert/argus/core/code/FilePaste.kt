package dev.houwert.argus.core.code

import java.net.URI
import java.nio.file.Paths

/** Paste's choices for files copied outside Argus, as the Mac's `CodePaste`. Pure, so it's testable. */
object FilePaste {
  /** Each name as it lands in a folder holding [taken]: a namesake gets `name copy`, never overwritten. */
  fun names(items: List<Pair<String, Boolean>>, taken: Set<String>): List<String> {
    val names = taken.toMutableSet()
    return items.map { (name, isFolder) ->
      (if (name in names) FileNames.duplicate(name, isFolder, names) else name).also { names += it }
    }
  }

  /** Why nothing may land in [folder] (worktree-relative), if so. */
  fun refusal(folder: String, names: List<String>): String? =
    if (".git" in folder.split('/') || ".git" in names) "Nothing can be pasted into “.git”; it belongs to git." else null

  /** Whether [destination] (an absolute folder) is [source] or inside it, both resolved, in [separator]'s terms. */
  fun isInside(destination: String, source: String, separator: Char = '/'): Boolean =
    destination == source || destination.startsWith(source.trimEnd(separator) + separator)

  /** The local files in a `text/uri-list` (what Linux file managers put on the clipboard). */
  fun parseUriList(text: String): List<String> = text.lineSequence()
    .map { it.trim() }
    .filter { it.startsWith("file:") }
    .mapNotNull { runCatching { Paths.get(URI(it)).toString() }.getOrNull() }
    .toList()
}
