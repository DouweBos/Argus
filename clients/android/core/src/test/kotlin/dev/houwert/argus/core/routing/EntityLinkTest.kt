package dev.houwert.argus.core.routing

import dev.houwert.argus.core.routing.EntityLink.Kind
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import dev.houwert.argus.core.routing.EntityReference as Ref

class EntityLinkTest {
  @Test
  fun kinds() {
    val cases = mapOf(
      "argus://sessions/s1/agents/a1" to Kind.Agent,
      "argus://sessions/s1/agents" to Kind.Session,
      "argus://sessions/s1/git/history" to Kind.Session,
      "argus://sessions/s1/git/history?commit=abc1234" to Kind.Commit,
      "argus://sessions/s1/git/branches/feat%2Fx" to Kind.Branch,
      "argus://automations/a1" to Kind.Automation,
      "argus://automations/a1/trigger" to Kind.Automation,
      "argus://automations/a1/runs/r1" to Kind.Run,
      "argus://automations/quick/runs/r1" to Kind.Run,
      "argus://teammates/t1" to Kind.Teammate,
      "argus://teammates/t1/memory" to Kind.Teammate,
      "argus://assistant" to Kind.Assistant,
      "argus://pull-requests/acme/web/12" to Kind.PullRequest,
      "argus://issues/ENG-42" to Kind.Issue,
      "argus://inbox/proposals/p1" to Kind.Proposal,
      "argus://inbox" to Kind.Inbox,
      "argus://blueprints/b1" to Kind.Blueprint,
      "argus://devices/ios/ABC" to Kind.Device,
      "argus://usage/cost" to Kind.Usage,
      "argus://settings/keyboard" to Kind.Settings,
      "argus://notifications" to Kind.Screen,
    )
    for ((url, kind) in cases) assertEquals(kind, EntityLink.parse(url)?.kind, url)
  }

  @Test
  fun pullRequestPillsCarryTheirState() {
    assertEquals("merged", EntityLink.parse("argus://pull-requests/acme/web/12?state=merged")?.pullRequestState)
    assertEquals("draft", EntityLink.parse("argus://pull-requests/acme/web/12?state=DRAFT")?.pullRequestState)
    assertNull(EntityLink.parse("argus://pull-requests/acme/web/12")?.pullRequestState)
    assertNull(EntityLink.parse("argus://pull-requests/acme/web/12?state=weird")?.pullRequestState)
    assertNull(EntityLink.parse("argus://issues/ENG-42?state=merged")?.pullRequestState)
    assertEquals(Kind.PullRequest, EntityLink.parse("argus://pull-requests/acme/web/12?state=open")?.kind)
  }

  @Test
  fun wireNames() {
    assertEquals("pull_request", Kind.PullRequest.wire)
    assertEquals("run", Kind.Run.wire)
  }

  @Test
  fun keepsThePathAndQuery() {
    assertEquals("/automations/a1/runs/r1?host=mini", EntityLink.parse("argus://automations/a1/runs/r1?host=mini")?.path)
  }

  @Test
  fun ignoresOtherLinks() {
    for (url in listOf("https://argus.houwert.dev/automations", "argus-file:///tmp/a.swift", "argus://nowhere/at/all")) {
      assertNull(EntityLink.parse(url), url)
    }
  }

  @Test
  fun extractsEachCardKindLinkOnceInOrder() {
    val refs = EntityLink.extract(
      listOf(
        "[Fix login](argus://sessions/s1/agents/a1) opened [#482](argus://pull-requests/acme/web/482)",
        "for [ARG-311](argus://issues/arg-311); [Fix login](argus://sessions/s1/agents/a1) again.",
        "[Sweep](argus://automations/au/runs/r1) [Nightly](argus://automations/au)",
        "[Delete builds](argus://inbox/proposals/p1) [Checkout](argus://sessions/s2/agents)",
        "[a1b2c3d](argus://sessions/s1/git/history?commit=a1b2c3d)",
        "[group PR](argus://pull-requests/g/sub/proj/7/guide)",
      ).joinToString("\n"),
    )
    assertEquals(
      listOf(
        Ref.Agent("/sessions/s1/agents/a1", "s1", "a1"),
        Ref.PullRequest("/pull-requests/acme/web/482", "acme/web", 482),
        Ref.Issue("/issues/arg-311", "ARG-311"),
        Ref.Run("/automations/au/runs/r1", "au", "r1"),
        Ref.Proposal("/inbox/proposals/p1", "p1"),
        Ref.Session("/sessions/s2/agents", "s2"),
        Ref.PullRequest("/pull-requests/g/sub/proj/7/guide", "g/sub/proj", 7),
      ),
      refs,
    )
  }

  @Test
  fun skipsLinksInCodeAndTheExcludedOne() {
    val refs = EntityLink.extract(
      "`[a](argus://inbox/proposals/p0)`\n```\n[b](argus://inbox/proposals/p1)\n```\n" +
        "[c](argus://inbox/proposals/p2) [me](argus://sessions/s1/agents)",
    ) { it is Ref.Session && it.sessionId == "s1" }
    assertEquals(listOf("/inbox/proposals/p2"), refs.map { it.path })
  }

  @Test
  fun labelsEachReferenceWithItsFirstLinksText() {
    val refs = EntityLink.extractLabelled("[Fix login](argus://sessions/s1/agents/a1) and [it](argus://sessions/s1/agents/a1)")
    assertEquals(listOf("Fix login"), refs.map { it.second })
  }

  @Test
  fun gitKindsGetNoCard() {
    assertEquals(emptyList(), EntityLink.extract("[x](argus://sessions/s1/git/branches/main) [y](argus://sessions/s1/git/history?commit=abc)"))
  }
}
