package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadAnchor
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ThreadAnchorsTest {
  private fun thread(
    id: String,
    surface: TeammateThreadSurface,
    at: Double?,
    main: Boolean? = null,
    archived: Boolean = false,
    replies: Long? = null,
    lastAt: Double? = null,
    unread: Boolean? = null,
  ) = TeammateThread(
    id, "t", surface, "title $id", "a-$id", 0.0, 0.0, lastMessageAt = lastAt, archived = archived, main = main,
    anchor = at?.let { TeammateThreadAnchor("asked $id", author = "Ann", at = it) }, replyCount = replies, unread = unread,
  )

  private fun message(id: String, at: Double?) = RemoteMessage(id, RemoteMessageRole.assistant, listOf(id), emptyList(), timestamp = at)

  @Test
  fun onlyOutsideThreadsWithAnAnchorAreAnchoredOldestFirst() {
    val anchors = ThreadAnchors.anchored(
      listOf(
        thread("slack", TeammateThreadSurface.slack, 30.0, replies = 2, lastAt = 40.0, unread = true),
        thread("linear", TeammateThreadSurface.linear, 10.0),
        thread("handoff", TeammateThreadSurface.handoff, 20.0),
        thread("main", TeammateThreadSurface.direct, 5.0, main = true),
        thread("earlier", TeammateThreadSurface.direct, 6.0),
        thread("archived", TeammateThreadSurface.slack, 7.0, archived = true),
        thread("silent", TeammateThreadSurface.slack, null),
      ),
    )
    assertEquals(listOf("linear", "handoff", "slack"), anchors.map { it.threadId })
    val slack = anchors.last()
    assertEquals(2, slack.replyCount)
    assertEquals(40.0, slack.lastReplyAt)
    assertTrue(slack.unread)
    assertEquals("Ann", slack.author)
  }

  @Test
  fun mergeSlotsAnchorsByTime() {
    val anchors = ThreadAnchors.anchored(
      listOf(thread("a", TeammateThreadSurface.slack, 15.0), thread("b", TeammateThreadSurface.slack, 50.0)),
    )
    val merged = ThreadAnchors.merge(listOf(message("m1", 10.0), message("m2", 20.0), message("m3", null)), anchors, complete = true)
    assertEquals(listOf("m1", "thread-anchor:a", "m2", "m3", "thread-anchor:b"), merged.map { it.id })
    val anchor = merged[1]
    assertEquals(RemoteMessageRole.user, anchor.role)
    assertEquals("Ann", anchor.author)
    assertEquals(15.0, anchor.timestamp)
    assertTrue(ThreadAnchors.isAnchor(anchor.id))
  }

  @Test
  fun anEmptyChatStillShowsItsAnchors() {
    val anchors = ThreadAnchors.anchored(listOf(thread("a", TeammateThreadSurface.slack, 15.0)))
    assertEquals(listOf("thread-anchor:a"), ThreadAnchors.merge(emptyList(), anchors, complete = false).map { it.id })
  }

  @Test
  fun anchorsOlderThanUnloadedHistoryWait() {
    val anchors = ThreadAnchors.anchored(
      listOf(thread("old", TeammateThreadSurface.slack, 5.0), thread("new", TeammateThreadSurface.slack, 25.0)),
    )
    val merged = ThreadAnchors.merge(listOf(message("m1", 10.0), message("m2", 20.0)), anchors, complete = false)
    assertEquals(listOf("m1", "m2", "thread-anchor:new"), merged.map { it.id })
  }

  @Test
  fun replyLabelReadsLikeSlack() {
    val now = 1_000_000.0
    val base = ThreadAnchor("t", TeammateThreadSurface.slack, "x", null, null, 0.0, 0, null, false)
    assertEquals("Reply", ThreadAnchors.replyLabel(base, now))
    assertEquals("1 reply · last reply 2m ago", ThreadAnchors.replyLabel(base.copy(replyCount = 1, lastReplyAt = now - 120_000), now))
    assertEquals("3 replies · last reply just now", ThreadAnchors.replyLabel(base.copy(replyCount = 3, lastReplyAt = now - 5_000), now))
    assertEquals("4 replies", ThreadAnchors.replyLabel(base.copy(replyCount = 4), now))
  }
}
