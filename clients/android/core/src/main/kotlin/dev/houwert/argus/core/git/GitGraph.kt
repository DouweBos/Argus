package dev.houwert.argus.core.git

/** A line between two lanes within one row: a merge comes in from above, a fork leaves below. */
data class GraphEdge(val fromCol: Int, val toCol: Int, val color: Int)

/**
 * One commit's row of the history graph, the shape Peacock's `GitGraphCell` draws: the node's
 * [column] and colour, the lanes passing through above and below it, and the edges joining them.
 * Colours are palette indices (`GitGraphPalette` in `:ui`).
 */
data class GraphRow(
  val column: Int,
  val color: Int,
  val laneCount: Int,
  /** Lanes coming in from the row above. */
  val lanesToTop: List<Int>,
  /** Lanes going down out of this row. */
  val lanesToBottom: List<Int>,
  /** Other lanes ending in this commit (the branch it was merged from). */
  val merges: List<GraphEdge>,
  /** Lanes this commit's second and later parents leave by. */
  val forks: List<GraphEdge>,
  val isMerge: Boolean,
  /** Each lane's colour; a column's colour below the node wins where it changes. */
  val laneColors: Map<Int, Int>,
)

object GitGraph {
  const val PALETTE_SIZE = 8

  /** One row per commit, newest first as `git log --date-order` lists them; [parents] are full hashes. */
  fun layout(commits: List<Pair<String, List<String>>>): List<GraphRow> {
    val lanes = ArrayList<String?>()
    val colors = ArrayList<Int>()
    var nextColor = 0
    fun open(hash: String): Int {
      val free = lanes.indexOf(null)
      val color = nextColor++ % PALETTE_SIZE
      if (free >= 0) {
        lanes[free] = hash
        colors[free] = color
        return free
      }
      lanes += hash
      colors += color
      return lanes.lastIndex
    }

    return commits.map { (hash, parents) ->
      val lanesToTop = lanes.indices.filter { lanes[it] != null }
      val topColors = lanesToTop.associateWith { colors[it] }
      val waiting = lanes.indices.filter { lanes[it] == hash }
      val column = waiting.firstOrNull() ?: open(hash)
      val color = colors[column]
      val merges = waiting.drop(1).map { GraphEdge(it, column, colors[it]) }
      for (col in waiting) lanes[col] = null

      // Two lanes waiting for one parent stay apart until it arrives, then merge into its node.
      lanes[column] = parents.firstOrNull()
      val forks = ArrayList<GraphEdge>()
      for (parent in parents.drop(1)) {
        val target = lanes.indexOf(parent).takeIf { it >= 0 } ?: open(parent)
        forks += GraphEdge(column, target, colors[target])
      }
      while (lanes.isNotEmpty() && lanes.last() == null) {
        lanes.removeAt(lanes.lastIndex)
        colors.removeAt(colors.lastIndex)
      }
      val lanesToBottom = lanes.indices.filter { lanes[it] != null }
      val laneColors = topColors + lanesToBottom.associateWith { colors[it] } + (column to color)
      GraphRow(
        column = column,
        color = color,
        laneCount = maxOf(lanesToTop.maxOrNull() ?: -1, lanesToBottom.maxOrNull() ?: -1, column) + 1,
        lanesToTop = lanesToTop,
        lanesToBottom = lanesToBottom,
        merges = merges,
        forks = forks,
        isMerge = parents.size > 1,
        laneColors = laneColors,
      )
    }
  }

  /** `%P`: parents separated by spaces, empty for a root commit. */
  fun parents(raw: String): List<String> = raw.split(' ').filter { it.isNotBlank() }
}
