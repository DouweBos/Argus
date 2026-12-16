package dev.houwert.argus.core.automations

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalEventKind
import dev.houwert.argus.kit.protocol.generated.RemoteSignalTriggerFire
import dev.houwert.argus.kit.protocol.generated.SignalFollow
import dev.houwert.argus.kit.protocol.generated.SignalFollowKind
import dev.houwert.argus.kit.protocol.generated.SignalFollowRef
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SignalFollowsTest {
  private val zone = ZoneId.of("Europe/Amsterdam")
  private val now = LocalDateTime.of(2026, 12, 15, 10, 0).atZone(zone).toInstant().toEpochMilli().toDouble()
  private val day = 86_400_000.0

  private fun follow(
    id: String,
    kind: SignalFollowKind = SignalFollowKind.slackThread,
    title: String = id,
    reason: String = "feedback on the new checkout flow",
    terms: List<String> = emptyList(),
    parentId: String? = null,
    via: String? = null,
    endsAt: Double? = now + 14 * day,
    endedAt: Double? = null,
    ref: SignalFollowRef = SignalFollowRef(),
  ) = SignalFollow(id, kind, "https://example.com/$id", title, reason, terms, parentId, via, now - day, endsAt, endedAt, null, ref)

  @Test
  fun derivedItemsSitUnderTheirParentAndEndedOnesMoveToTheirOwnGroup() {
    val follows = listOf(
      follow("issue", SignalFollowKind.linearIssue, parentId = "pr", via = "#1234"),
      follow("thread"),
      follow("pr", SignalFollowKind.pullRequest, terms = listOf("one-page checkout", "express pay")),
      follow("project", SignalFollowKind.linearProject, parentId = "pr", via = "#1234"),
      follow("old", endedAt = now - day),
    )
    val sections = SignalFollows.sections(follows, now, zone)
    assertEquals(listOf("thread", "pr", "issue", "project"), sections.active.map { it.follow.id })
    assertEquals(listOf(false, false, true, true), sections.active.map { it.derived })
    assertEquals(listOf("old"), sections.ended.map { it.follow.id })
    assertEquals("feedback on the new checkout flow · ended 14 Dec", sections.ended.single().subtitle)
  }

  @Test
  fun aChildWhoseParentIsElsewhereStandsOnItsOwn() {
    val sections = SignalFollows.sections(listOf(follow("issue", parentId = "gone")), now, zone)
    assertFalse(sections.active.single().derived)
  }

  @Test
  fun subtitlesCarryTheReasonTermsAndEnd() {
    val pr = follow("pr", SignalFollowKind.pullRequest, terms = listOf("one-page checkout", "express pay"), endsAt = now + 14 * day)
    assertEquals("feedback on the new checkout flow · one-page checkout, express pay · until 29 Dec", SignalFollows.subtitle(pr, false, now, zone))
    val derived = follow("issue", SignalFollowKind.linearIssue, via = "#1234", endsAt = null)
    assertEquals("via #1234 · no end", SignalFollows.subtitle(derived, true, now, zone))
    assertEquals("until 5 Jan 2027", SignalFollows.endLabel(follow("y", endsAt = now + 21 * day), now, zone))
    // Terms belong to a PR only.
    assertEquals("feedback on the new checkout flow · until 29 Dec", SignalFollows.subtitle(follow("t", terms = listOf("x")), false, now, zone))
  }

  @Test
  fun endingTomorrowPutsExtendFirst() {
    val soon = follow("soon", endsAt = now + day)
    assertEquals("ends tomorrow", SignalFollows.endLabel(soon, now, zone))
    assertTrue(SignalFollows.endingSoon(soon, now, zone))
    assertEquals("ends today", SignalFollows.endLabel(follow("today", endsAt = now + 3_600_000.0), now, zone))
    assertFalse(SignalFollows.endingSoon(follow("later", endsAt = now + 3 * day), now, zone))
    assertFalse(SignalFollows.endingSoon(follow("forever", endsAt = null), now, zone))
    assertFalse(SignalFollows.endingSoon(follow("ended", endsAt = now, endedAt = now), now, zone))
  }

  @Test
  fun catchUpIsOnActiveRowsOnly() {
    val sections = SignalFollows.sections(
      listOf(follow("thread"), follow("soon", endsAt = now + day), follow("old", endedAt = now - day)), now, zone,
    )
    val (thread, soon) = sections.active
    assertEquals(
      listOf(FollowMenuItem.Open, FollowMenuItem.Extend, FollowMenuItem.CatchUp, FollowMenuItem.StopFollowing),
      SignalFollows.menu(thread),
    )
    assertEquals(
      listOf(FollowMenuItem.Extend, FollowMenuItem.Open, FollowMenuItem.CatchUp, FollowMenuItem.StopFollowing),
      SignalFollows.menu(soon),
    )
    assertFalse(FollowMenuItem.CatchUp in SignalFollows.menu(sections.ended.single()))
  }

  @Test
  fun extendOffersAWeekTwoWeeksAMonthAndNoEnd() {
    val active = SignalFollows.extensions(follow("a", endsAt = now + 2 * day), now, zone)
    assertEquals(listOf("1 week", "2 weeks", "1 month", "No end"), active.map { it.label })
    assertEquals(now + 9 * day, active[0].endsAt)
    assertEquals(now + 2 * day + 31 * day, active[2].endsAt)
    assertNull(active[3].endsAt)
    // An ended follow comes back counted from now.
    assertEquals(now + 7 * day, SignalFollows.extensions(follow("e", endsAt = now - 5 * day, endedAt = now - 5 * day), now, zone)[0].endsAt)
  }

  @Test
  fun theEmptyStateNamesTheTeammate() {
    assertEquals("Send @scout a Slack thread, a channel or a pull request to follow.", SignalFollows.emptyMessage("scout"))
    assertEquals("Add a Slack thread, a channel, a pull request, or a Linear issue or project to follow.", SignalFollows.emptyMessage(null))
  }

  @Test
  fun openGoesInAppForAPullRequestOrLinearIssue() {
    val pr = follow("pr", SignalFollowKind.pullRequest, ref = SignalFollowRef(repo = "houwert/argus", number = 1234.0))
    assertEquals("houwert/argus" to 1234, SignalFollows.pullRequest(pr))
    assertEquals("ARG-12", SignalFollows.linearIssue(follow("i", SignalFollowKind.linearIssue, ref = SignalFollowRef(identifier = "ARG-12"))))
    assertNull(SignalFollows.pullRequest(follow("t")))
  }

  @Test
  fun thePickerKeepsEveryKindItDoesNotShow() {
    assertEquals(
      listOf(RemoteSignalEventKind.newIssue, RemoteSignalEventKind.ciFailed, RemoteSignalEventKind.threadReply, RemoteSignalEventKind("future_kind")),
      SignalEvents.picked(listOf("thread_reply", "future_kind", "ci_failed", "new_issue")),
    )
    // Every follow-only kind is shown, grouped by source.
    assertEquals(listOf("Slack", "GitHub", "Linear"), followEventGroups.map { it.source })
    val followKinds = listOf(
      RemoteSignalEventKind.threadReply, RemoteSignalEventKind.channelMessage, RemoteSignalEventKind.featureMentioned,
      RemoteSignalEventKind.prComment, RemoteSignalEventKind.projectIssue, RemoteSignalEventKind.issueComment,
    )
    assertTrue(SignalEvents.shown.containsAll(followKinds))
  }

  @Test
  fun aFollowChangeKeepsUnsavedEditsAndTheEventItTurnedOn() {
    val draft = newAutomationDetail(name = "Edited", triggerKind = RemoteAutomationTriggerKind.signal, cron = null)
      .copy(id = "a", signal = defaultSignalTrigger.copy(on = listOf(RemoteSignalEventKind.ciFailed)))
    val saved = draft.copy(
      name = "Saved", follows = listOf(follow("pr")),
      signal = defaultSignalTrigger.copy(on = listOf(RemoteSignalEventKind.newIssue, RemoteSignalEventKind.prComment)),
    )
    val next = draft.withFollowsFrom(saved)
    assertEquals("Edited", next.name)
    assertEquals(listOf("pr"), next.follows!!.map { it.id })
    assertEquals(listOf(RemoteSignalEventKind.ciFailed, RemoteSignalEventKind.newIssue, RemoteSignalEventKind.prComment), next.signal!!.on)
  }

  @Test
  fun dailyRunsSendTheirTimeAndNeverTheFollowList() {
    val signal = defaultSignalTrigger.copy(on = listOf(RemoteSignalEventKind.threadReply)).withFire(RemoteSignalTriggerFire.daily)
    assertEquals("09:00", signal.dailyAt)
    val draft = newAutomationDetail(name = "A", triggerKind = RemoteAutomationTriggerKind.signal, cron = null, playbook = "p")
      .copy(id = "a", signal = signal.copy(dailyAt = "17:30"), follows = listOf(follow("pr")))
    val patch = ProtocolJson.encode(MethodsTypes.AutomationsUpdateParams.serializer(), MethodsTypes.AutomationsUpdateParams("a", AutomationInput.patch(draft)))
      .jsonObject["patch"]!!.jsonObject
    val sent = patch["signal"]!!.jsonObject
    assertEquals(JsonPrimitive("daily"), sent["fire"])
    assertEquals(JsonPrimitive("17:30"), sent["daily_at"])
    assertEquals("""["thread_reply"]""", sent["on"].toString())
    assertNull(patch["follows"])
    assertTrue(patch["timezone"] is JsonPrimitive)
    assertNull(draft.signalError)
    assertEquals("Pick the time of day the daily run happens.", draft.copy(signal = signal.copy(dailyAt = "9am")).signalError)
  }
}
