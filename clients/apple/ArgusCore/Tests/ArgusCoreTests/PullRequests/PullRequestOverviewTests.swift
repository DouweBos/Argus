@testable import ArgusCore
import Foundation
import Testing

private func pr(
  mergeable: String = "MERGEABLE", draft: Bool = false, state: String = "OPEN", merged: Bool = false,
  decision: String? = nil, checks: [PullRequestOverview.Check] = [], headRefExists: Bool = true,
  comments: [PullRequestOverview.Comment] = [], commits: [PullRequestOverview.Commit] = [], canEdit: Bool = true
) -> PullRequestOverview {
  PullRequestOverview(
    repo: "acme/luma", number: 4367, title: "Build the Home row", url: "https://github.com/acme/luma/pull/4367",
    nodeId: "PR_1", state: state, isDraft: draft, merged: merged, mergeable: mergeable, headRef: "feat/row",
    baseRef: "main", author: .init(login: "douwe"), createdAt: nil, body: "", bodyBlocks: [], reactions: [],
    lastEditedBy: nil, lastEditedAt: nil, viewerLogin: "douwe", canEdit: canEdit, reviewDecision: decision, reviewers: [],
    assignees: [], participants: [], labels: [], linkedIssues: [], stackedOn: [], stackedBy: [], checks: checks,
    comments: comments, commits: commits, unresolvedThreads: 0, headRefExists: headRefExists, lastVisitedAt: nil,
    repoRoot: nil, additions: 1, deletions: 1)
}

private func check(_ name: String, _ status: String, _ conclusion: String? = nil, required: Bool = false)
  -> PullRequestOverview.Check
{
  .init(name: name, status: status, conclusion: conclusion, required: required)
}

private func at(_ minutes: Double) -> Date { Date(timeIntervalSince1970: 1_800_000_000 + minutes * 60) }

private func comment(_ id: String, _ minutes: Double, by author: String = "maya") -> PullRequestOverview.Comment {
  .init(
    id: id, author: .init(login: author), createdAt: at(minutes), isReview: false, reviewState: nil, url: nil,
    body: id, blocks: [], reactions: [], isAuthor: false, lastEditedBy: nil, inline: [])
}

private func commit(_ oid: String, _ minutes: Double) -> PullRequestOverview.Commit {
  .init(oid: oid, shortOid: oid, subject: oid, author: nil, date: at(minutes), url: "")
}

struct PullRequestVerdictTests {
  @Test func conflictsWinAndReasonListsTheRest() {
    let verdict = PullRequestVerdict(
      pr(
        mergeable: "CONFLICTING", draft: true,
        checks: [check("a", "completed", "failure"), check("b", "completed", "failure"), check("c", "completed", "success")]))
    #expect(verdict.kind == .conflicts)
    #expect(verdict.headline == "Merge conflicts")
    #expect(verdict.reason == "Also: 2 checks failing, draft")
    #expect(verdict.action == .resolveInSession)
  }

  @Test func draftOtherwiseGreenOffersReadyForReview() {
    let verdict = PullRequestVerdict(pr(draft: true, checks: [check("a", "completed", "success")]))
    #expect(verdict.kind == .draft)
    #expect(verdict.action == .readyForReview)
    #expect(verdict.reason == "Mark it ready for review when it's done.")
  }

  @Test func greenIsReadyToMerge() {
    let verdict = PullRequestVerdict(pr(decision: "APPROVED", checks: [check("a", "completed", "success")]))
    #expect(verdict.kind == .ready)
    #expect(verdict.action == .merge)
  }

  @Test func mergedOffersDeleteBranchOnlyWhileItExists() {
    #expect(PullRequestVerdict(pr(state: "MERGED", merged: true)).action == .deleteBranch)
    #expect(PullRequestVerdict(pr(state: "MERGED", merged: true, headRefExists: false)).action == nil)
    #expect(PullRequestVerdict(pr(state: "MERGED", merged: true)).headline == "Merged into main")
  }

  @Test func closedOffersReopen() {
    let verdict = PullRequestVerdict(pr(state: "CLOSED"))
    #expect(verdict.headline == "Closed without merge")
    #expect(verdict.action == .reopen)
  }

  @Test func pendingCountsOnlyRequiredChecksWhenSomeAre() {
    let checks = [
      check("a", "in_progress", required: true), check("b", "queued", required: true), check("c", "in_progress"),
      check("d", "in_progress", required: true),
    ]
    #expect(PullRequestVerdict(pr(checks: checks)).headline == "3 required pending")
    #expect(PullRequestVerdict(pr(checks: [check("c", "in_progress")])).headline == "1 check pending")
    #expect(ChecksSummary(checks).label == "3 required pending")
  }
}

struct PullRequestTimelineTests {
  @Test func commitsAreRowsAtTheirTime() {
    let timeline = PullRequestTimeline(
      pr(comments: [comment("c1", 0), comment("c2", 30)], commits: [commit("k1", 10), commit("k2", 20), commit("k3", 40)]),
      lastVisit: nil)
    #expect(timeline.entries.map(\.id) == ["c:c1", "k:k1", "c:c2", "k:k3"])
    if case .commits(let run) = timeline.entries[1] { #expect(run.map(\.oid) == ["k1", "k2"]) }
  }

  @Test func newDividerSitsAboveFirstNewerEntry() {
    let timeline = PullRequestTimeline(
      pr(comments: [comment("c1", 0), comment("c2", 30)], commits: [commit("k1", 10), commit("k2", 20)]),
      lastVisit: at(15))
    #expect(timeline.entries.map(\.id) == ["c:c1", "k:k1", "new", "k:k2", "c:c2"])
  }

  @Test func filtersKeepCommitsOnlyUnderAll() {
    let mine = PullRequestTimeline(
      pr(comments: [comment("c1", 0, by: "douwe"), comment("c2", 5)], commits: [commit("k1", 1)]), filter: .mine,
      lastVisit: nil)
    #expect(mine.entries.map(\.id) == ["c:c1"])
  }

  @Test func activitySaysWhatIsNew() {
    let overview = pr(comments: [comment("c1", 0), comment("c2", 30), comment("c3", 31, by: "douwe")], commits: [commit("k1", 40)])
    #expect(PullRequestTimeline.activity(overview, lastVisit: at(10)) == "1 new comment · 1 new commit")
    #expect(PullRequestTimeline.activity(overview, lastVisit: at(50)) == "No new activity")
  }

  @Test func reactionsToggleTheViewersOwn() {
    let start = [Reaction(content: .rocket, count: 1, mine: true)]
    #expect(Reaction.toggled(start, .rocket).isEmpty)
    #expect(Reaction.toggled(start, .thumbsUp).map(\.content) == [.thumbsUp, .rocket])
  }

  @Test func editNeedsPermission() {
    #expect(!pr(canEdit: false).offersEdit(control: true))
    #expect(!pr(canEdit: true).offersEdit(control: false))
    #expect(pr(canEdit: true).offersEdit(control: true))
  }

  @Test func bypassOfferedOnlyWhenBlockedAndAllowed() {
    let failing = [check("ci", "completed", "failure", required: true)]
    let pending = [check("ci", "in_progress", required: true)]
    func can(_ base: PullRequestOverview, allowed: Bool = true, control: Bool = true) -> Bool {
      var p = base
      p.canBypass = allowed
      return p.offersBypass(control: control)
    }
    #expect(can(pr(checks: failing)))
    #expect(can(pr(checks: pending)))
    #expect(can(pr(decision: "REVIEW_REQUIRED")))
    #expect(can(pr(decision: "CHANGES_REQUESTED")))

    #expect(!can(pr(checks: failing), allowed: false))
    #expect(!can(pr(checks: failing), control: false))
    #expect(!can(pr(mergeable: "CONFLICTING", checks: failing)))
    #expect(!can(pr(draft: true, checks: failing)))
    #expect(!can(pr()))
    #expect(!can(pr(state: "MERGED", merged: true)))
    #expect(!can(pr(state: "CLOSED", checks: failing)))
  }
}

@MainActor
struct PullRequestDescriptionEditTests {
  @Test func savingSendsTheBodyAndReloads() async {
    let backend = RecordingBackend(kind: .gateway)
    backend.reply("github.edit_pull_request_body", #"{"accepted":true}"#)
    let host = HostStore()
    await host.attach(backend)
    let store = PullRequestsStore(host: host)

    let failure = await store.editDescription(repo: "acme/luma", number: 482, body: "New body")
    #expect(failure == nil)
    let call = backend.calls("github.edit_pull_request_body").first
    #expect(call?.params["repo"] == .string("acme/luma"))
    #expect(call?.params["body"] == .string("New body"))
    #expect(!backend.calls("github.pull_request").isEmpty)
  }

  @Test func aFailedSaveComesBackForTheEditorNotTheBanner() async {
    let backend = RecordingBackend(kind: .gateway)
    backend.fail("github.edit_pull_request_body")
    let host = HostStore()
    await host.attach(backend)
    let store = PullRequestsStore(host: host)

    let failure = await store.editDescription(repo: "acme/luma", number: 482, body: "New body")
    #expect(failure?.hasPrefix("Couldn't save the description") == true)
    #expect(store.error == nil)
  }
}
