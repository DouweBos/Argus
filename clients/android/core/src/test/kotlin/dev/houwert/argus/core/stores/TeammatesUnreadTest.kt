package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.decode
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import kotlin.test.Test
import kotlin.test.assertEquals

class TeammatesUnreadTest {
  private val base = decode(
    TeammateSummary.serializer(),
    """{"teammate":{"id":"t","name":"Ci Fixer","handle":"ci","tagline":"Fixes CI","color":"blue",
      "avatar":{"kind":"initials"},"enabled":true,"scope":{"repo_roots":[]},"source_ids":[],
      "guardrails":{"confidence_threshold":0.7,"max_concurrent_sessions":1,"max_files_changed":10,
      "max_cost_usd_per_run":1,"max_run_minutes":30,"path_denylist":[],"require_clean_ci":false,
      "retry_other_accounts":false,"push_to_existing_branches":false},"created_at":0,"updated_at":0},
      "duty_count":2,"has_unread_report":false}""",
  )

  private fun summary(id: String, unread: Boolean, lastRunAt: Double?) =
    base.copy(teammate = base.teammate.copy(id = id), hasUnreadReport = unread, lastRunAt = lastRunAt)

  @Test
  fun onlyUnreadNewestRunFirst() {
    val list = listOf(
      summary("old", true, 1.0),
      summary("read", false, 9.0),
      summary("never", true, null),
      summary("new", true, 5.0),
    )
    assertEquals(listOf("new", "old", "never"), TeammatesStore.unreadOf(list).map { it.teammate.id })
  }

  @Test
  fun noneUnreadIsEmpty() {
    assertEquals(emptyList(), TeammatesStore.unreadOf(listOf(summary("a", false, 1.0))))
  }
}
