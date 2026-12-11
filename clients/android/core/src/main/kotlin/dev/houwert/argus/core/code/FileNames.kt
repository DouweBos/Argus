package dev.houwert.argus.core.code

/** Worktree-relative path arithmetic for the file tree's actions, as the Mac's `CodeFileNames`. */
object FileNames {
  /** `""` for something at the top of the worktree. */
  fun parent(path: String): String = path.substringBeforeLast('/', "")

  fun name(path: String): String = path.substringAfterLast('/')

  fun join(parent: String, name: String): String = if (parent.isEmpty()) name else "$parent/$name"

  /** Where [path] ends up when [from] moves to [to]: itself or anything inside it; null for anything else. */
  fun moved(path: String, from: String, to: String): String? = when {
    path == from -> to
    path.startsWith("$from/") -> to + path.removePrefix(from)
    else -> null
  }

  fun isInside(path: String, folder: String): Boolean = folder.isEmpty() || path == folder || path.startsWith("$folder/")

  /** A name's stem and extension as Finder splits them: `a.test.ts` is `a.test` + `.ts`; a folder or `.env` is all stem. */
  fun split(name: String, isFolder: Boolean): Pair<String, String> {
    val dot = name.lastIndexOf('.')
    if (isFolder || dot <= 0) return name to ""
    return name.substring(0, dot) to name.substring(dot)
  }

  /** `name copy.ext`, then `name copy 2.ext`, … — the first [taken] doesn't hold. */
  fun duplicate(name: String, isFolder: Boolean, taken: Set<String>): String {
    val (stem, ext) = split(name, isFolder)
    val first = "$stem copy$ext"
    if (first !in taken) return first
    var n = 2
    while ("$stem copy $n$ext" in taken) n++
    return "$stem copy $n$ext"
  }

  sealed interface Validation {
    /** Nothing typed: drop the edit. */
    data object Empty : Validation
    data class Valid(val name: String) : Validation
    data class Invalid(val reason: String) : Validation
  }

  /** New files and folders may name subfolders (`src/new.ts`); a rename stays in its folder. */
  fun validate(typed: String, allowsSubfolders: Boolean): Validation {
    val name = typed.trim()
    if (name.isEmpty()) return Validation.Empty
    if (!allowsSubfolders && '/' in name) return Validation.Invalid("A name can't contain “/”.")
    val parts = name.split('/')
    if (name.startsWith("/") || parts.any { it.isEmpty() }) return Validation.Invalid("That isn't a valid name.")
    if (parts.any { it == "." || it == ".." }) return Validation.Invalid("A name can't be “.” or “..”.")
    if (parts.any { it == ".git" }) return Validation.Invalid("“.git” belongs to git.")
    return Validation.Valid(name)
  }
}
