package dev.houwert.argus.core.transcript

import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.kit.protocol.generated.RemoteMessageTeammate
import kotlin.test.Test
import kotlin.test.assertEquals

class TeammateMentionsTest {
  private val team = mapOf(
    "reviewer" to TeammateMentions.Target("t-rev", "PR Reviewer"),
    "ci-fixer" to TeammateMentions.Target("t-ci", "CI Fixer"),
  )

  @Test fun aTeammatesHandleLinksToItsPageLabelledWithItsName() {
    assertEquals(
      "[CI Fixer](argus://teammates/t-ci) why is main red? Ask [PR Reviewer](argus://teammates/t-rev).",
      TeammateMentions.linked("@ci-fixer why is main red? Ask @reviewer.", team),
    )
  }

  @Test fun pathsEmailsUnknownHandlesAndCapitalsStayAsTyped() {
    val text = "@reviewer.md @docs/reviewer @./reviewer me@reviewer @Reviewer @nobody"
    assertEquals(text, TeammateMentions.linked(text, team))
  }

  @Test fun aHandleInsideInlineCodeStaysAsTyped() {
    assertEquals(
      "Run `@reviewer` then ask [PR Reviewer](argus://teammates/t-rev)",
      TeammateMentions.linked("Run `@reviewer` then ask @reviewer", team),
    )
  }

  @Test fun withNoTeammatesNothingChanges() {
    assertEquals("@reviewer", TeammateMentions.linked("@reviewer", emptyMap()))
  }

  @Test fun theLinkOpensTheTeammate() {
    assertEquals(EntityLink.Kind.Teammate, EntityLink.parse(TeammateMentions.url(team.getValue("reviewer")))?.kind)
  }

  @Test fun aRecordedMentionFollowsItsTeammateByIdUnderItsCurrentName() {
    val renamed = mapOf("ci" to TeammateMentions.Target("t-ci", "Build Doctor"))
    val linked = TeammateMentions.linked("@ci-fixer look", listOf(RemoteMessageTeammate("ci-fixer", "t-ci")), renamed)
    assertEquals(TeammateMentions.Linked("[Build Doctor](argus://teammates/t-ci) look", emptySet()), linked)
  }

  @Test fun aRecordedMentionOfATeammateThatsGoneStaysPlainEvenWhenItsHandleIsTakenAgain() {
    val taken = team + ("old-bot" to TeammateMentions.Target("t-new", "New Bot"))
    val linked = TeammateMentions.linked("@old-bot and @reviewer", listOf(RemoteMessageTeammate("old-bot", "t-gone")), taken)
    assertEquals(TeammateMentions.Linked("@old-bot and [PR Reviewer](argus://teammates/t-rev)", setOf("old-bot")), linked)
  }

  @Test fun aMessageThatRecordedNothingGoesByTheLiveHandles() {
    assertEquals(
      TeammateMentions.Linked("[PR Reviewer](argus://teammates/t-rev)", emptySet()),
      TeammateMentions.linked("@reviewer", null, team),
    )
  }
}
