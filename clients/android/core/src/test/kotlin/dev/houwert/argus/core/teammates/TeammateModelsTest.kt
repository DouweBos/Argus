package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.support.decode
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class TeammateModelsTest {
  @Test
  fun initialsTakeTwoLetters() {
    assertEquals("CF", TeammateText.initials("ci fixer"))
    assertEquals("RE", TeammateText.initials("Reviewer"))
    assertEquals("DB", TeammateText.initials("dep-bumper"))
    assertEquals("?", TeammateText.initials("  "))
  }

  @Test
  fun avatarRoundTripsItsSymbol() {
    assertEquals(TeammateSymbol.leaf, teammateAvatar(TeammateSymbol.leaf).symbol)
    assertNull(teammateAvatar(null).symbol)
  }

  @Test
  fun onlyOutsideConversationsAreLabelled() {
    assertNull(TeammateText.surfaceLabel(TeammateThreadSurface.direct))
    assertEquals("Slack", TeammateText.surfaceLabel(TeammateThreadSurface.slack))
    assertEquals("From a teammate", TeammateText.surfaceLabel(TeammateThreadSurface.handoff))
  }

  @Test
  fun headerShowsTheHandleAndWhetherItIsPaused() {
    assertEquals("@reviewer", TeammateText.headerSubtitle("reviewer", enabled = true))
    assertEquals("@reviewer · paused", TeammateText.headerSubtitle("reviewer", enabled = false))
  }

  private val summary = decode(
    TeammateSummary.serializer(),
    """{"teammate":{"id":"t","name":"Ci Fixer","handle":"ci","tagline":"Fixes CI","color":"blue",
      "avatar":{"kind":"initials"},"enabled":true,"scope":{"repo_roots":[]},"source_ids":[],
      "guardrails":{"confidence_threshold":0.7,"max_concurrent_sessions":1,"max_files_changed":10,
      "max_cost_usd_per_run":1,"max_run_minutes":30,"path_denylist":[],"require_clean_ci":false,
      "retry_other_accounts":false,"push_to_existing_branches":false},"created_at":0,"updated_at":0},
      "duty_count":2,"has_unread_report":false}""",
  )

  private fun thread(title: String, openedAt: Double) =
    TeammateThread("th", "t", TeammateThreadSurface.direct, title, "a", 0.0, openedAt, archived = false)

  @Test
  fun previewPrefersWorkThenTheLatestConversationThenTheTagline() {
    val talked = summary.copy(latestThread = thread("Flaky login test", 5.0))
    assertEquals("Working on a duty", TeammateText.preview(talked.copy(working = true)))
    assertEquals("Flaky login test", TeammateText.preview(talked))
    assertEquals("Fixes CI", TeammateText.preview(summary.copy(latestThread = thread(" ", 5.0))))
    assertEquals("Fixed, retry passes", TeammateText.preview(summary.copy(latestThread = thread("Flaky login test", 5.0).copy(lastMessage = "Fixed, retry passes"))))
    assertEquals("No conversations yet", TeammateText.preview(summary.copy(teammate = summary.teammate.copy(tagline = ""))))
  }

  @Test
  fun lastActivityIsTheLaterOfARunAndAConversation() {
    assertNull(TeammateText.lastActivityAt(summary))
    assertEquals(9.0, TeammateText.lastActivityAt(summary.copy(lastRunAt = 9.0, latestThread = thread("x", 5.0))))
    assertEquals(12.0, TeammateText.lastActivityAt(summary.copy(lastRunAt = 9.0, latestThread = thread("x", 12.0))))
    assertEquals(5.0, TeammateText.lastActivityAt(summary.copy(latestThread = thread("x", 5.0))))
    assertEquals(20.0, TeammateText.lastActivityAt(summary.copy(lastRunAt = 9.0, latestThread = thread("x", 5.0).copy(lastMessageAt = 20.0))))
  }

  private fun chat(id: String, surface: TeammateThreadSurface, createdAt: Double, lastAt: Double, main: Boolean? = null, archived: Boolean = false) =
    TeammateThread(id, "t", surface, id, "a", createdAt, lastAt, archived = archived, main = main)

  @Test
  fun mainThreadIsTheMarkedOne() {
    val threads = listOf(
      chat("old", TeammateThreadSurface.direct, 1.0, 9.0),
      chat("marked", TeammateThreadSurface.direct, 0.5, 2.0, main = true),
      chat("slack", TeammateThreadSurface.slack, 5.0, 10.0),
    )
    assertEquals("marked", mainThread(threads)?.id)
    assertEquals(listOf("slack", "old"), sideThreads(threads).map { it.id })
  }

  @Test
  fun olderHostsFallBackToTheNewestDirectThread() {
    val threads = listOf(
      chat("first", TeammateThreadSurface.direct, 1.0, 20.0),
      chat("second", TeammateThreadSurface.direct, 3.0, 4.0),
      chat("newer-archived", TeammateThreadSurface.direct, 8.0, 8.0, archived = true),
      chat("linear", TeammateThreadSurface.linear, 9.0, 9.0),
    )
    assertEquals("second", mainThread(threads)?.id)
    assertEquals(listOf("first", "linear"), sideThreads(threads).map { it.id })
  }

  @Test
  fun archivedMainIsSkipped() {
    val threads = listOf(chat("gone", TeammateThreadSurface.direct, 5.0, 5.0, main = true, archived = true), chat("slack", TeammateThreadSurface.slack, 1.0, 1.0))
    assertNull(mainThread(threads))
    assertEquals(listOf("slack"), sideThreads(threads).map { it.id })
  }
}
