package dev.houwert.argus.ui.gallery

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.teammates.TeammatesOverview
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationRunStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailure
import dev.houwert.argus.kit.protocol.generated.TeammateThreadFailureKind
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.teammates.BackgroundAutomationsSection
import dev.houwert.argus.ui.teammates.TeammateCard
import dev.houwert.argus.ui.teammates.TeammatesNowStrip

private val now = System.currentTimeMillis().toDouble()
private const val HOUR = 3_600_000.0

private val guardrails = AutomationGuardrails(0.7, 1.0, 10.0, 1.0, 30.0, emptyList(), requireCleanCi = false, retryOtherAccounts = false, pushToExistingBranches = false)

private fun card(
  id: String, name: String, tagline: String, color: TeammateColor, symbol: TeammateSymbol?,
  duties: Int = 2, enabled: Boolean = true, working: Boolean = false, duty: String? = null,
  unread: Boolean = false, thread: TeammateThread? = null,
) = TeammateSummary(
  Teammate(
    id, name, id, tagline, color, teammateAvatar(symbol), enabled = enabled, scope = TeammateScope(emptyList()), sourceIds = emptyList(),
    guardrails = guardrails, createdAt = 0.0, updatedAt = 0.0,
  ),
  dutyCount = duties.toDouble(), lastRunAt = now - 2 * HOUR, hasUnreadReport = unread, latestThread = thread, working = working, workingDuty = duty,
)

private fun thread(title: String, surface: TeammateThreadSurface, failure: TeammateThreadFailure? = null, last: String? = null) =
  TeammateThread("th-$title", "t", surface, title, "a", now - HOUR, now - HOUR, lastMessageAt = now - 0.5 * HOUR, lastMessage = last, archived = false, failure = failure)

private fun automation(id: String, name: String, teammate: String? = null, next: Double? = null, last: Double? = null, cron: String? = "0 9 * * 1-5", kind: RemoteAutomationTriggerKind = RemoteAutomationTriggerKind.schedule) =
  RemoteAutomation(id = id, name = name, description = "", enabled = true, triggerKind = kind, cron = cron, projects = emptyList(), lastRunAt = last, nextRunAt = next, running = false, teammateId = teammate)

private val team = listOf(
  card("ci", "Ci Fixer", "Keeps main green", TeammateColor.blue, TeammateSymbol.wrench, working = true, duty = "Nightly flaky-test sweep"),
  card("review", "Reviewer", "Reads every pull request", TeammateColor.purple, null, unread = true, thread = thread("Can you look at the billing export PR?", TeammateThreadSurface.slack, last = "Left three comments on the billing export, one blocking")),
  card("triage", "Triage", "Sorts new Linear issues", TeammateColor.orange, TeammateSymbol.tray, thread = thread("Fix it", TeammateThreadSurface.linear, TeammateThreadFailure(TeammateThreadFailureKind.limit, "Hit the usage limit.", now))),
  card("deps", "Dep Bumper", "", TeammateColor.green, TeammateSymbol.shippingbox, duties = 1, enabled = false),
  card("scout", "Scout", "", TeammateColor.pink, null, duties = 0),
)

private val automations = listOf(
  automation("d1", "Flaky sweep", "ci", next = now + 14 * HOUR),
  automation("d2", "Weekly bump", "deps", next = now + 30 * HOUR),
  automation("d3", "On new issue", "triage", cron = null, kind = RemoteAutomationTriggerKind.signal),
  automation("b1", "Morning digest", next = now + 3 * HOUR, last = now - 21 * HOUR),
  automation("b2", "Release notes", next = now + 50 * HOUR),
  automation("b3", "Stale branches", cron = null, kind = RemoteAutomationTriggerKind.manual, last = now - 72 * HOUR),
)

/** The teammates list's pieces: the Now strip both ways, every card state, the background section. */
@Composable
internal fun TeammatesListStories() {
  val parts = TeammatesOverview.nowParts(team, automations)
  Story("Teammates list: Now strip") {
    TeammatesNowStrip(parts, wide = false) {}
    TeammatesNowStrip(parts, wide = true) {}
  }
  Story("Teammates list: cards") {
    team.forEach { TeammateCard(it, TeammatesOverview.footer(it, automations)) }
    TeammateCard(team[1], TeammatesOverview.footer(team[1], automations), hovered = true)
  }
  Story("Teammates list: background automations") {
    BackgroundAutomationsSection(
      TeammatesOverview.background(automations),
      { if (it.id == "b1") RemoteAutomationRunStatus.failed else RemoteAutomationRunStatus.succeeded },
      onShowAll = {}, onOpen = {},
    )
  }
}
