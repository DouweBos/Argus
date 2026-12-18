package dev.houwert.argus.core.transcript

import dev.houwert.argus.core.routing.EntityLink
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

  @Test fun withNoTeammatesNothingChanges() {
    assertEquals("@reviewer", TeammateMentions.linked("@reviewer", emptyMap()))
  }

  @Test fun theLinkOpensTheTeammate() {
    assertEquals(EntityLink.Kind.Teammate, EntityLink.parse(TeammateMentions.url(team.getValue("reviewer")))?.kind)
  }
}
