import ArgusCore
import Foundation
import Testing

struct EntityLinkTests {
  @Test(arguments: [
    ("argus://sessions/s1/agents/a1", EntityLink.Kind.agent),
    ("argus://sessions/s1/agents", .session),
    ("argus://sessions/s1/git/history", .session),
    ("argus://sessions/s1/git/history?commit=abc1234", .commit),
    ("argus://sessions/s1/git/branches/feat%2Fx", .branch),
    ("argus://automations/a1", .automation),
    ("argus://automations/a1/trigger", .automation),
    ("argus://automations/a1/runs/r1", .run),
    ("argus://automations/quick/runs/r1", .run),
    ("argus://teammates/t1", .teammate),
    ("argus://teammates/t1/memory", .teammate),
    ("argus://assistant", .assistant),
    ("argus://pull-requests/acme/web/12", .pullRequest),
    ("argus://actions/acme/web/runs/9120004412", .ciRun),
    ("argus://sessions/s1/git/actions?run=91", .ciRun),
    ("argus://sessions/s1/git/actions", .session),
    ("argus://issues/ENG-42", .issue),
    ("argus://inbox/proposals/p1", .proposal),
    ("argus://blueprints/b1", .blueprint),
    ("argus://widgets/w1", .widget),
    ("argus://devices/ios/ABC", .device),
    ("argus://usage/cost", .usage),
    ("argus://inbox", .inbox),
    ("argus://settings/keyboard", .settings),
    ("argus://settings", .settings),
    ("argus://notifications", .screen),
  ])
  func kind(link: String, kind: EntityLink.Kind) throws {
    #expect(try #require(EntityLink(string: link)).kind == kind)
  }

  @Test func keepsThePathAndQuery() throws {
    let link = try #require(EntityLink(string: "argus://automations/a1/runs/r1?host=mini"))
    #expect(link.path == "/automations/a1/runs/r1?host=mini")
  }

  @Test(arguments: ["https://argus.houwert.dev/automations", "argus-file:///tmp/a.swift", "argus://nowhere/at/all", "mailto:a@b.c"])
  func ignoresOtherLinks(link: String) {
    #expect(EntityLink(string: link) == nil)
  }

  @Test func externalIssueCarriesItsURLAndState() throws {
    let link = try #require(EntityLink(
      string: "argus://external/issue?url=https%3A%2F%2Fgitlab.com%2Facme%2Fapps%2Fluma%2F-%2Fissues%2F31&state=closed"))
    #expect(link.kind == .externalIssue)
    #expect(link.externalURL == URL(string: "https://gitlab.com/acme/apps/luma/-/issues/31"))
    #expect(link.issueState == "closed")
    #expect(link.pullRequestState == nil)
    #expect(EntityReference(link: link) == nil)
  }

  @Test(arguments: [
    "argus://external/issue?url=javascript%3Aalert(1)&state=open",
    "argus://external/issue?url=file%3A%2F%2F%2Fetc%2Fpasswd&state=open",
    "argus://external/issue?url=argus%3A%2F%2Fsettings&state=open",
    "argus://external/issue?state=open",
    "argus://external/issue?url=&state=open",
  ])
  func externalIssueRejectsAnythingButHTTP(link: String) {
    #expect(EntityLink(string: link) == nil)
  }

  @Test func inAppLinksHaveNoExternalURL() throws {
    #expect(try #require(EntityLink(string: "argus://pull-requests/acme/web/12")).externalURL == nil)
  }

  @Test func nestedGitLabMergeRequestIsAPullRequest() throws {
    let link = try #require(EntityLink(string: "argus://pull-requests/acme/apps/luma/12?state=merged"))
    #expect(link.kind == .pullRequest)
    #expect(link.pullRequestState == "merged")
    #expect(EntityReference(link: link)?.target == .pullRequest(repo: "acme/apps/luma", number: 12))
  }

  @Test func listsEachCardKindLinkOnceInOrder() {
    let refs = EntityLink.extract(
      from: [
        "[Fix login](argus://sessions/s1/agents/a1) opened [#482](argus://pull-requests/acme/web/482)",
        "for [ARG-311](argus://issues/arg-311); [Fix login](argus://sessions/s1/agents/a1) again.",
        "[Sweep](argus://automations/au/runs/r1) [Nightly](argus://automations/au)",
        "[Delete builds](argus://inbox/proposals/p1) [Checkout](argus://sessions/s2/agents)",
        "[a1b2c3d](argus://sessions/s1/git/history?commit=a1b2c3d)",
        "[group PR](argus://pull-requests/g/sub/proj/7/guide)",
      ].joined(separator: "\n"))
    #expect(refs.map(\.target) == [
      .agent(sessionId: "s1", agentId: "a1"),
      .pullRequest(repo: "acme/web", number: 482),
      .issue(identifier: "ARG-311"),
      .run(automationId: "au", runId: "r1"),
      .proposal(id: "p1"),
      .session(id: "s2"),
      .pullRequest(repo: "g/sub/proj", number: 7),
    ])
    #expect(refs.map(\.path) == [
      "/sessions/s1/agents/a1", "/pull-requests/acme/web/482", "/issues/arg-311", "/automations/au/runs/r1",
      "/inbox/proposals/p1", "/sessions/s2/agents", "/pull-requests/g/sub/proj/7/guide",
    ])
    #expect(refs.first?.label == "Fix login")
  }

  @Test func skipsLinksInCodeAndTheOneExcluded() {
    let refs = EntityLink.extract(
      from: "`[a](argus://inbox/proposals/p0)`\n```\n[b](argus://inbox/proposals/p1)\n```\n"
        + "[c](argus://inbox/proposals/p2) [me](argus://sessions/s1/agents)",
      excluding: { $0.target == .session(id: "s1") })
    #expect(refs.map(\.path) == ["/inbox/proposals/p2"])
  }

  @Test func referenceWithoutALinkOpensItsRoute() {
    #expect(EntityReference(.proposal(id: "p1"), label: "").path == "/inbox/proposals/p1")
    #expect(EntityReference(.session(id: "s1"), label: "").link.kind == .session)
  }

  @Test func namesARunByRepositoryOrSessionOncePerRun() {
    let refs = EntityLink.extract(
      from: "[CI](argus://actions/acme/web/runs/91) then [again](argus://sessions/s1/git/actions?run=91) "
        + "and [other](argus://sessions/s1/git/actions?run=92)")
    #expect(refs.map(\.target) == [
      .ciRun(repo: "acme/web", sessionId: nil, runId: 91),
      .ciRun(repo: nil, sessionId: "s1", runId: 92),
    ])
    #expect(refs.map(\.path) == ["/actions/acme/web/runs/91", "/sessions/s1/git/actions?run=92"])
    #expect(refs.map(\.key) == ["ciRun:91", "ciRun:92"])
    #expect(refs.first?.kind.rawValue == "ci_run")
  }

  @Test(arguments: ["argus://actions/acme/web/runs/latest", "argus://actions/acme/web"])
  func isNoLinkWithoutANumericRun(link: String) {
    #expect(EntityLink(string: link) == nil)
  }

  @Test func runReferenceWithoutALinkKeepsItsPath() {
    #expect(EntityReference(.ciRun(repo: "acme/web", sessionId: nil, runId: 7), label: "").path == "/actions/acme/web/runs/7")
    #expect(
      EntityReference(.ciRun(repo: nil, sessionId: "s1", runId: 7), label: "").path == "/sessions/s1/git/actions?run=7")
  }
}
