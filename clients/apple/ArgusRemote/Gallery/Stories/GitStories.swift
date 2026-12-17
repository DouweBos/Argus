#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The phone's git screens on `GalleryGit`'s repository, the Mac's git stories' twins.
  enum GitStories {
    private static let root = GalleryGit.rootSessionId
    private static let worktree = GalleryGit.worktreeSessionId

    static var all: [GalleryStory] {
      [
        GalleryStory("git/changes", fixtures: fixtures(worktree), setup: sessions) {
          ChangesView(sessionId: worktree, label: "Merge strategy")
        },
        // A cross-project session: each repository on its own row, one merged, one setting up.
        GalleryStory(
          "git/changes/cross-project", fixtures: GalleryFixtures.crossProjectGit(sessionId: worktree),
          setup: { await GalleryFixtures.loadCrossProject($0.host) }
        ) {
          ChangesView(sessionId: worktree, label: "Merge strategy")
        },
        GalleryStory("git/changes/last-turn", fixtures: fixtures(worktree), setup: sessions) {
          ChangesView(sessionId: worktree, label: "Merge strategy", mode: "turn")
        },
        // The draft pull request as pushed, two comments waiting for the agent, and the agent has moved on since.
        GalleryStory(
          "git/changes/pull-request",
          fixtures: fixtures(worktree).merging(GalleryFixtures.gitPullRequest(sessionId: worktree, path: GalleryGit.repoRoot)) {
            _, pr in pr
          },
          setup: { stage in
            await sessions(stage)
            seedReview(stage.host)
          }
        ) {
          ChangesView(sessionId: worktree, label: "Merge strategy", mode: "pull_request")
        },
        // A layer of a four-branch stack: one needs a restack, one sits on a merged parent.
        GalleryStory(
          "git/changes/branch-stack",
          fixtures: fixtures(worktree).merging(GalleryFixtures.gitBranchStack(sessionId: worktree)) { _, stack in stack },
          setup: sessions
        ) {
          ChangesView(sessionId: worktree, label: "Merge strategy", mode: SessionDiffScope.layer(GalleryGit.branch).mode)
        },
        GalleryStory("timeline", fixtures: fixtures(worktree), setup: sessions) {
          SessionTimelineView(sessionId: worktree, label: "Merge strategy")
        },
        GalleryStory("git/file-diff", fixtures: fixtures(worktree), setup: sessions) {
          FileDiffView(sessionId: worktree, path: "src/session/merge.ts", mode: "working")
        },
        GalleryStory("git/diff-attribution", fixtures: fixtures(worktree), setup: sessions) {
          FileDiffView(sessionId: worktree, path: "src/session/merge.ts", mode: "branch")
        },
        GalleryStory("git/branches", fixtures: fixtures(root), setup: sessions) {
          BranchesView(sessionId: root, repoRoot: GalleryGit.repoRoot, label: "luma")
        },
        GalleryStory("git/branch", fixtures: fixtures(root), setup: sessions) {
          BranchView(sessionId: root, repoRoot: GalleryGit.repoRoot, branch: branch)
        },
        GalleryStory("git/compare", fixtures: fixtures(root), setup: sessions) {
          BranchCompareView(sessionId: root, left: "main", right: GalleryGit.branch)
        },
        GalleryStory("git/commit", fixtures: fixtures(root), setup: sessions) {
          CommitView(
            sessionId: root, hash: "be0f64aa5da08bb03468cd5b4597dee33a4282d2",
            subject: "feat(session): merge a session back into its base branch")
        },
        GalleryStory("git/stashes", fixtures: fixtures(root), setup: sessions) {
          StashesView(sessionId: root, label: "luma")
        },
        // A dozen runs across workflows and branches: one running, one queued, two failed.
        GalleryStory("git/actions", fixtures: actions(.running), setup: sessions) {
          ActionsView(sessionId: root, label: "luma")
        },
        // CI on the session's branch with its tests still going.
        GalleryStory("git/actions/run", fixtures: actions(.running), setup: sessions) {
          ActionsRunView(sessionId: root, runId: GalleryFixtures.actionsRunningId, label: "CI #1482")
        },
        // A failed attempt 2 with its test failure and a deprecation warning.
        GalleryStory("git/actions/run/failed", fixtures: actions(.failed), setup: sessions) {
          ActionsRunView(sessionId: root, runId: GalleryFixtures.actionsFailedId, label: "CI #1481")
        },
        // Every kind of input a workflow_dispatch form asks for, defaults filled in.
        GalleryStory("git/actions/dispatch", chrome: false, fixtures: actions(.running), setup: sessions) {
          ActionsDispatchSheet(sessionId: root, branch: "main", workflows: GalleryFixtures.actionsWorkflows) {}
        },
        // A finished run's uploads: one to download, one too big for a phone, one expired.
        GalleryStory("git/actions/artifacts", fixtures: actions(.failed)) {
          Screen { ActionsArtifactsSection(sessionId: root, run: GalleryFixtures.actionsFailedRun) }
            .navigationTitle("CI #1481")
        },
        GalleryStory("git/actions/workflow-file", fixtures: actions(.failed), setup: sessions) {
          WorkflowFileView(sessionId: root, path: ".github/workflows/ci.yml", ref: "1f962d1", label: "CI")
        },
        GalleryStory("git/actions/log", fixtures: actions(.failed), setup: sessions) {
          ActionsJobLogView(
            sessionId: root, runId: GalleryFixtures.actionsFailedId, jobId: GalleryFixtures.actionsFailedJobId,
            label: "Unit tests (node 24)")
        },
        GalleryStory("git/pull-requests", fixtures: GalleryFixtures.pullRequests) {
          PullRequestsView()
        },
        GalleryStory("git/pull-request", fixtures: GalleryFixtures.pullRequests) {
          PullRequestView(repo: "acme/luma", number: 482, label: "Pick a merge strategy per project")
        },
        // The merge box's Checks cell unfolded, as GitHub groups them, with Required tags.
        GalleryStory("git/pull-request/checks", fixtures: GalleryFixtures.pullRequestChecks) {
          PullRequestView(
            repo: "acme/luma", number: 482, label: "Pick a merge strategy per project", checksUnfolded: true)
        },
        // The checks section: the grouped list, a run pushing its own screen.
        GalleryStory("git/pull-request/checks-tab", fixtures: GalleryFixtures.pullRequestChecks) {
          PullRequestView(repo: "acme/luma", number: 482, label: "Pick a merge strategy per project", tab: .checks)
        },
        // The description's editor open on its markdown: Write / Preview, Save and Cancel.
        GalleryStory("git/pull-request/editing", fixtures: GalleryFixtures.pullRequests) {
          PullRequestView(
            repo: "acme/luma", number: 482, label: "Pick a merge strategy per project", startsEditing: true)
        },
        GalleryStory("git/pull-request/approved", fixtures: GalleryFixtures.pullRequests(.approved)) {
          PullRequestView(repo: "acme/luma", number: 479, label: "Debounce terminal resize events")
        },
        // Failing checks and a required review, for a viewer GitHub lets bypass: Bypass rules and merge.
        GalleryStory("git/pull-request/bypass", fixtures: GalleryFixtures.pullRequests(.bypass)) {
          PullRequestView(repo: "acme/luma", number: 491, label: "Hotfix the release feed URL")
        },
        GalleryStory("git/pull-request/merged", fixtures: GalleryFixtures.pullRequests(.merged)) {
          PullRequestView(repo: "acme/luma", number: 470, label: "Move the diff parser into its own module")
        },
        // An iPad split narrower than 900pt: one column, as in Slide Over.
        GalleryStory("git/pull-request/narrow", fixtures: GalleryFixtures.pullRequests) {
          NarrowSplit(width: 600) {
            PullRequestView(repo: "acme/luma", number: 482, label: "Pick a merge strategy per project")
          }
        },
        // No body: the muted line with Edit beside it, no card.
        GalleryStory("git/pull-request/no-description", fixtures: GalleryFixtures.pullRequests(.noDescription)) {
          PullRequestView(repo: "acme/luma", number: 488, label: "Bump the bundled Node to 24.4")
        },
        GalleryStory("git/review-guide", fixtures: GalleryFixtures.reviewGuide(.ready), setup: sessions) {
          ReviewGuideView(target: .session(id: worktree), label: "Guide")
        },
        GalleryStory("git/review-guide/pull-request", fixtures: GalleryFixtures.reviewGuide(.ready)) {
          ReviewGuideView(target: .pullRequest(repo: "acme/luma", number: 482, headSha: nil), label: "#482 guide")
        },
        GalleryStory("git/review-guide/generating", fixtures: GalleryFixtures.reviewGuide(.generating)) {
          ReviewGuideView(target: .session(id: worktree), label: "Guide")
        },
        GalleryStory("git/review-guide/failed", fixtures: GalleryFixtures.reviewGuide(.failed)) {
          ReviewGuideView(target: .session(id: worktree), label: "Guide")
        },
      ]
    }

    private static func actions(_ open: GalleryFixtures.ActionsRun) -> [String: String] {
      fixtures(root).merging(GalleryFixtures.actions(open)) { _, ci in ci }
    }

    private static func fixtures(_ sessionId: String) -> [String: String] {
      GalleryFixtures.git(sessionId: sessionId).merging(GalleryFixtures.pullRequests) { git, _ in git }
    }

    @MainActor
    private static func seedReview(_ host: HostStore) {
      host.reviews.clear(worktree)
      for (line, text, body) in [
        (18, "  if (!branch) {", "Throw a string here: command handlers surface string errors."),
        (21, "  return git.merge(branch, { strategy })", "Name what this counts."),
      ] {
        host.reviews.add(
          DiffReviewComment(
            path: "src/session/merge.ts", side: .new, lines: line...line, excerpt: [text], hunk: "",
            scope: "pull request #482 at 8d716d2", body: body),
          sessionId: worktree)
      }
    }

    @MainActor
    private static func sessions(_ stage: GalleryStage) async {
      await stage.host.loadSessions(repoRoot: GalleryGit.repoRoot)
    }

    private static var branch: RemoteGitBranch {
      let json = GalleryFixtures.git(sessionId: root)[RemoteMethod.sessionsBranches.rawValue] ?? "{}"
      struct List: Decodable { let branches: [RemoteGitBranch] }
      let list = try? ProtocolCodec.decoder.decode(List.self, from: Data(json.utf8))
      // The fixture is ours; a missing branch is a bug in it.
      return list!.branches.first { $0.name == GalleryGit.branch }!
    }
  }

  /// The screen at most `width` wide, against the leading edge as in an iPad split; a phone keeps its own width.
  private struct NarrowSplit<Content: View>: View {
    @Environment(\.theme) private var theme
    let width: CGFloat
    @ViewBuilder let content: Content

    var body: some View {
      GeometryReader { proxy in
        HStack(spacing: 0) {
          content.frame(width: min(width, proxy.size.width))
          Rectangle().fill(theme.border).frame(width: 1)
          theme.bgSecondary.ignoresSafeArea()
        }
      }
    }
  }
#endif
