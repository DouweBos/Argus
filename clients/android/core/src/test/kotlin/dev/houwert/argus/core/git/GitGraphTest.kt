package dev.houwert.argus.core.git

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class GitGraphTest {
  @Test
  fun aStraightLineStaysInOneLane() {
    val rows = GitGraph.layout(listOf("c" to listOf("b"), "b" to listOf("a"), "a" to emptyList()))
    assertEquals(listOf(0, 0, 0), rows.map { it.column })
    assertEquals(listOf(emptyList(), listOf(0), listOf(0)), rows.map { it.lanesToTop })
    assertEquals(listOf(listOf(0), listOf(0), emptyList()), rows.map { it.lanesToBottom })
    assertEquals(1, rows.map { it.color }.distinct().size)
  }

  /** m merges f into main: f gets its own lane, which closes into the base commit. */
  @Test
  fun aMergeForksAndRejoins() {
    val rows = GitGraph.layout(
      listOf(
        "m" to listOf("b", "f"),
        "f" to listOf("a"),
        "b" to listOf("a"),
        "a" to emptyList(),
      ),
    )
    val (m, f, b, a) = rows
    assertTrue(m.isMerge)
    assertEquals(listOf(GraphEdge(0, 1, m.forks.single().color)), m.forks)
    assertEquals(listOf(0, 1), m.lanesToBottom)
    assertEquals(1, f.column)
    assertEquals(emptyList(), f.forks)
    assertEquals(listOf(0, 1), f.lanesToBottom)
    assertEquals(0, b.column)
    // Both lanes wait for a; the second merges into its node.
    assertEquals(0, a.column)
    assertEquals(listOf(GraphEdge(1, 0, f.color)), a.merges)
    assertEquals(emptyList(), a.lanesToBottom)
    assertEquals(2, m.laneCount)
  }

  /** Two branch tips over one base: the second tip's lane merges into the base's node. */
  @Test
  fun twoTipsMeetAtTheirBase() {
    val rows = GitGraph.layout(listOf("x" to listOf("a"), "y" to listOf("a"), "a" to emptyList()))
    assertEquals(listOf(0, 1, 0), rows.map { it.column })
    assertEquals(listOf(0, 1), rows[2].lanesToTop)
    assertEquals(listOf(GraphEdge(1, 0, rows[1].color)), rows[2].merges)
    assertEquals(emptyList(), rows[2].lanesToBottom)
  }

  @Test
  fun freedLanesAreReused() {
    val rows = GitGraph.layout(
      listOf(
        "m2" to listOf("m1", "g"),
        "g" to listOf("m1"),
        "m1" to listOf("base", "f"),
        "f" to listOf("base"),
        "base" to emptyList(),
      ),
    )
    assertEquals(listOf(0, 1, 0, 1, 0), rows.map { it.column })
    assertTrue(rows.all { it.laneCount <= 2 })
  }

  @Test
  fun parsesParents() {
    assertEquals(listOf("a", "b"), GitGraph.parents("a b"))
    assertEquals(emptyList(), GitGraph.parents(""))
  }
}
