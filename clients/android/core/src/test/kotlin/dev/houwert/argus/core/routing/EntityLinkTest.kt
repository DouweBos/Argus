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
      "argus://actions/acme/web/runs/9120004412" to Kind.CiRun,
      "argus://sessions/s1/git/actions?run=91" to Kind.CiRun,
      "argus://sessions/s1/git/actions" to Kind.Session,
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
  fun externalIssuesCarryTheirUrlAndState() {
    val link = EntityLink.parse("argus://external/issue?url=https%3A%2F%2Fgithub.com%2Facme%2Fweb%2Fissues%2F12&state=closed")
    assertEquals(Kind.ExternalIssue, link?.kind)
    assertEquals("https://github.com/acme/web/issues/12", link?.externalUrl)
    assertEquals("closed", link?.issueState)
    assertNull(link?.reference)
    val gitlab = EntityLink.parse("argus://external/issue?url=https%3A%2F%2Fgitlab.com%2Fg%2Fsub%2Fp%2F-%2Fissues%2F3&state=open")
    assertEquals("https://gitlab.com/g/sub/p/-/issues/3", gitlab?.externalUrl)
    assertEquals("open", gitlab?.issueState)
    assertNull(EntityLink.parse("argus://external/issue?url=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Fissues%2F1&state=merged")?.issueState)
  }

  @Test
  fun externalIssuesOpenOnlyTheWeb() {
    for (url in listOf("javascript%3Aalert(1)", "file%3A%2F%2F%2Fetc%2Fpasswd", "argus%3A%2F%2Fsessions%2Fs1", "https%3A%2F%2F", "")) {
      assertNull(EntityLink.parse("argus://external/issue?url=$url&state=open"), url)
    }
    assertNull(EntityLink.parse("argus://external/issue?state=open"))
    assertNull(EntityLink.parse("argus://external/other?url=https%3A%2F%2Fgithub.com"))
  }

  @Test
  fun gitLabMergeRequestsInNestedGroupsParse() {
    val link = EntityLink.parse("argus://pull-requests/group/sub/project/12?state=open")
    assertEquals(Kind.PullRequest, link?.kind)
    assertEquals("open", link?.pullRequestState)
    assertEquals(Ref.PullRequest("/pull-requests/group/sub/project/12?state=open", "group/sub/project", 12), link?.reference)
  }

  @Test
  fun wireNames() {
    assertEquals("pull_request", Kind.PullRequest.wire)
    assertEquals("run", Kind.Run.wire)
    assertEquals("ci_run", Kind.CiRun.wire)
  }

  @Test
  fun keepsThePathAndQuery() {
    assertEquals("/automations/a1/runs/r1?host=mini", EntityLink.parse("argus://automations/a1/runs/r1?host=mini")?.path)
  }

  @Test
  fun aSentToNoteOpensTheTeammatesConversationAtTheMessage() {
    val link = EntityLink.parse("argus://teammates/t/threads/th?message=m")
    assertEquals(Kind.Teammate, link?.kind)
    assertEquals(ArgusRoute.Teammate("t", TeammatePage.Chat("th", "m")), link?.let { ArgusRoute.parse(it.path) })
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

  @Test
  fun actionsRunsAreNamedByRepositoryOrSessionOncePerRun() {
    val refs = EntityLink.extract(
      "[CI](argus://actions/acme/web/runs/91) then [again](argus://sessions/s1/git/actions?run=91) and [other](argus://sessions/s1/git/actions?run=92)",
    )
    assertEquals(
      listOf(
        Ref.CiRun("/actions/acme/web/runs/91", "acme/web", null, 91),
        Ref.CiRun("/sessions/s1/git/actions?run=92", null, "s1", 92),
      ),
      refs,
    )
  }

  @Test
  fun actionsLinksNeedANumericRun() {
    assertNull(EntityLink.parse("argus://actions/acme/web/runs/latest"))
    assertNull(EntityLink.parse("argus://actions/acme/web"))
  }

  @Test
  fun watchedCiReadsWatchCommands() {
    val cases = mapOf(
      "gh run watch 91" to WatchedCi.Run(null, 91),
      "gh run watch 91 --exit-status -i 10" to WatchedCi.Run(null, 91),
      "gh -R acme/web run watch 91" to WatchedCi.Run("acme/web", 91),
      "gh run watch --repo=acme/web 91 && echo done" to WatchedCi.Run("acme/web", 91),
      "gh pr checks 482 --watch" to WatchedCi.Checks(null, 482),
      "gh pr checks --watch --fail-fast" to WatchedCi.Checks(null, null),
      "gh pr checks 482 --watch -R acme/web" to WatchedCi.Checks("acme/web", 482),
    )
    for ((command, want) in cases) assertEquals(want, WatchedCi.parse(command), command)
  }

  @Test
  fun watchedCiIgnoresOtherCommands() {
    for (command in listOf(
      "gh run watch", "gh pr checks 482", "gh pr checks feat/x --watch", "gh run view 91", "echo gh run watch 91", "gh run watch 91 -R not-a-repo",
    )) {
      assertNull(WatchedCi.parse(command), command)
    }
  }
}
