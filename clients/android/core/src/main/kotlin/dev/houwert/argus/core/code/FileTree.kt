package dev.houwert.argus.core.code

/** A worktree's files as folders: built once from the flat path list, shown as rows under what's expanded. */
class FileTree private constructor(private val root: Node) {
  class Node(val name: String, val path: String, val isDirectory: Boolean) {
    internal val children = sortedMapOf<String, Node>()
    /** Folders first, then names, ignoring case. */
    val sortedChildren: List<Node> by lazy {
      children.values.sortedWith(compareBy<Node>({ !it.isDirectory }, { it.name.lowercase() }, { it.name }))
    }
  }

  /** One visible row: its node and how deep it sits. */
  data class Row(val node: Node, val depth: Int) {
    val path: String get() = node.path
  }

  /** The rows to draw: top-level entries, and the children of every expanded folder. */
  fun rows(expanded: Set<String>): List<Row> {
    val out = ArrayList<Row>()
    fun walk(node: Node, depth: Int) {
      for (child in node.sortedChildren) {
        out += Row(child, depth)
        if (child.isDirectory && child.path in expanded) walk(child, depth + 1)
      }
    }
    walk(root, 0)
    return out
  }

  companion object {
    /** [folders] adds folders with nothing in them yet (git lists files only). */
    fun of(paths: List<String>, folders: Set<String> = emptySet()): FileTree {
      val root = Node("", "", true)
      for (folder in folders) {
        var node = root
        for (part in folder.split('/').filter { it.isNotEmpty() }) {
          val childPath = if (node.path.isEmpty()) part else node.path + "/" + part
          node = node.children.getOrPut(part) { Node(part, childPath, isDirectory = true) }
        }
      }
      for (path in paths) {
        var node = root
        val parts = path.split('/').filter { it.isNotEmpty() }
        for ((i, part) in parts.withIndex()) {
          val last = i == parts.lastIndex
          val childPath = if (node.path.isEmpty()) part else node.path + "/" + part
          node = node.children.getOrPut(part) { Node(part, childPath, isDirectory = !last) }
        }
      }
      return FileTree(root)
    }

    /** Every folder above [path], so revealing a file opens the way to it. */
    fun ancestors(path: String): Set<String> {
      val parts = path.split('/').dropLast(1)
      return parts.indices.mapTo(HashSet()) { parts.subList(0, it + 1).joinToString("/") }
    }
  }
}
