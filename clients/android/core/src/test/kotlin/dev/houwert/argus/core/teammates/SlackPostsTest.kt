package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.TeammateSlackPost
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.kit.util.ToolGroups
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class SlackPostsTest {
  private fun thread(posts: List<TeammateSlackPost>?) =
    TeammateThread("th", "t", TeammateThreadSurface.slack, "x", "a", 0.0, 0.0, archived = false, slackPosts = posts)

  private fun reply(id: String, at: Double) = RemoteMessage(id, RemoteMessageRole.assistant, listOf(id), emptyList(), timestamp = at)

  @Test
  fun olderHostsHaveNoPosts() {
    assertEquals(emptyList(), SlackPosts.of(thread(null)))
    assertEquals(emptyList(), SlackPosts.of(null))
  }

  @Test
  fun postsAreOldestFirstWithTheirThread() {
    val posts = SlackPosts.of(thread(listOf(TeammateSlackPost("2.0", "second", 20.0, editedAt = 25.0), TeammateSlackPost("1.0", "first", 10.0))))
    assertEquals(listOf("1.0", "2.0"), posts.map { it.ts })
    assertEquals("th", posts[0].threadId)
    assertEquals(25.0, posts[1].editedAt)
    assertEquals("slack-post:th:1.0", posts[0].messageId)
    assertTrue(SlackPosts.isPost(posts[0].messageId))
  }

  @Test
  fun aPostSitsRightAfterTheReplyItWasPostedFrom() {
    val posts = SlackPosts.of(thread(listOf(TeammateSlackPost("1.0", "Staging is back.", 12.0))))
    val messages = listOf(reply("ask", 5.0), reply("answer", 11.0), reply("next", 30.0))
    val merged = SlackPosts.merge(messages, posts, complete = true)
    assertEquals(listOf("ask", "answer", "slack-post:th:1.0", "next"), merged.map { it.id })
    val post = merged[2]
    assertEquals(listOf("Staging is back."), post.textBlocks)
    assertEquals(12.0, post.timestamp)
  }

  @Test
  fun aPostIsNeverFoldedIntoTheTurnsWork() {
    val post = SlackPosts.message(SlackPostRef("th", "1.0", "Done.", 12.0, null))
    assertTrue(post.role != RemoteMessageRole.assistant)
    assertTrue(ToolGroups.hasVisibleContent(post))
  }

  @Test
  fun postsOlderThanUnloadedHistoryWait() {
    val posts = SlackPosts.of(thread(listOf(TeammateSlackPost("1.0", "old", 1.0), TeammateSlackPost("2.0", "new", 40.0))))
    val merged = SlackPosts.merge(listOf(reply("m", 10.0)), posts, complete = false)
    assertEquals(listOf("m", "slack-post:th:2.0"), merged.map { it.id })
  }
}
