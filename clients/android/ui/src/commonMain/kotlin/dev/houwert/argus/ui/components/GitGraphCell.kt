package dev.houwert.argus.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GraphRow
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.GitGraphPalette

/** Width of one graph lane; twin of Peacock's `LANE_WIDTH`. */
val GitGraphLaneWidth: Dp = 12.dp

/**
 * One row of the commit graph, Peacock's `GitGraphCell` in Compose: the lanes through the row, the
 * merges coming in and forks leaving, and the commit's node (a ring for a merge).
 */
@Composable
fun GitGraphCell(
  row: GraphRow,
  rowHeight: Dp,
  modifier: Modifier = Modifier,
  /** The widest row's lane count, so every row's text starts at one column. */
  minLanes: Int = 0,
) {
  val background = ArgusTheme.colors.bg
  val lanes = maxOf(row.laneCount, row.column + 1, minLanes)
  Canvas(modifier.width(GitGraphLaneWidth * lanes + 4.dp).height(rowHeight)) {
    val lane = GitGraphLaneWidth.toPx()
    val stroke = 1.6.dp.toPx()
    val radius = 3.5.dp.toPx()
    val mid = size.height / 2
    // Bleeds past the row so the lines meet across row borders.
    val top = -1f
    val bottom = size.height + 1f
    fun x(col: Int) = col * lane + lane / 2 + 2.dp.toPx()
    fun color(col: Int) = GitGraphPalette.lane(row.laneColors[col] ?: col)

    val mergeOrigins = row.merges.map { it.fromCol }.toSet()
    // Lanes passing the node run top to bottom; the node's own lane stops and starts at the node.
    for (col in row.lanesToTop) {
      if (col in mergeOrigins) continue
      drawLine(color(col), Offset(x(col), top), Offset(x(col), if (col == row.column) mid else bottom), stroke)
    }
    // Lanes opened here are drawn by their forks.
    if (row.column in row.lanesToBottom) drawLine(color(row.column), Offset(x(row.column), mid), Offset(x(row.column), bottom), stroke)
    for (merge in row.merges) {
      drawLine(GitGraphPalette.lane(merge.color), Offset(x(merge.fromCol), top), Offset(x(merge.toCol), mid), stroke)
    }
    for (fork in row.forks) {
      drawLine(GitGraphPalette.lane(fork.color), Offset(x(fork.fromCol), mid), Offset(x(fork.toCol), bottom), stroke)
    }
    val node = Offset(x(row.column), mid)
    val nodeColor = GitGraphPalette.lane(row.color)
    if (row.isMerge) {
      drawCircle(background, radius, node)
      drawCircle(nodeColor, radius, node, style = Stroke(stroke))
    } else {
      drawCircle(nodeColor, radius, node)
    }
  }
}
