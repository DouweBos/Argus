#if DEBUG
  import ArgusCore
  import ArgusUI
  import Foundation
  import GroveKit
  import GroveUIKit
  import SwiftUI

  /// The git panel on `GalleryGit`'s repository, built on disk once per run.
  enum GitStories {
    static let directory = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("argus-gallery-git-\(getpid())")
    static var rootPath: String { directory.appendingPathComponent("luma").path }
    static var worktreePath: String { directory.appendingPathComponent("luma-worktrees/\(GalleryGit.branch)").path }
    private static let screen = CGSize(width: 1180, height: 720)

    static var all: [GalleryStory] {
      [
        panel("git/changes", worktree: true, view: .working),
        panel("git/changes/last-turn", worktree: true, view: .working, scope: .lastTurn),
        // The draft pull request as pushed, two comments waiting for the agent, and the agent has moved on since.
        panel("git/changes/pull-request", worktree: true, view: .working, scope: .pullRequest, pullRequest: true),
        // A layer of a four-branch stack: one needs a restack, one sits on a merged parent.
        panel("git/changes/branch-stack", worktree: true, view: .working, scope: .layer(GalleryGit.branch), branchStack: true),
        panel("git/changes/file", worktree: true, view: .working, file: "src/session/merge.ts"),
        // A staged addition, which takes hunk and line actions like an edit.
        panel("git/changes/added-file", worktree: true, view: .working, file: "src/session/strategy.test.ts"),
        panel("git/branch", worktree: true, view: .branch),
        // A cross-project session: the sidebar lists each repository, one merged, one setting up.
        panel("git/branch/cross-project", worktree: true, view: .branch, crossProject: true),
        // Twelve turns over two agents, one whose checkpoint is gone and one restored to.
        panel("timeline", worktree: true, view: .timeline(turn: nil)),
        panel("timeline/turn", worktree: true, view: .timeline(turn: "gallery-turn-9")),
        panel("git/branches", worktree: false, view: .branches(nil)),
        panel("git/history", worktree: false, view: .history),
        panel("git/compare", worktree: false, view: .compare(left: "main", right: GalleryGit.branch)),
        panel("git/stashes", worktree: false, view: .stashes),
        GalleryStory(
          "git/pull-requests", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestsScreen()
        },
        GalleryStory(
          "git/pull-request", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482)
        },
        // Green, approved and waiting for the merge.
        GalleryStory(
          "git/pull-request/approved", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests(.approved),
          setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 479)
        },
        // Failing checks and a required review, for a viewer GitHub lets bypass: Bypass rules and merge.
        GalleryStory(
          "git/pull-request/bypass", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests(.bypass),
          setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 491)
        },
        GalleryStory(
          "git/pull-request/merged", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests(.merged),
          setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 470)
        },
        // Tall enough for the whole timeline: commits on the rail, the New divider, a line comment.
        GalleryStory(
          "git/pull-request/timeline", size: CGSize(width: 1180, height: 2700), chrome: true,
          fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482)
        },
        // Under 900pt: one column, the sidebar as chips under the merge box.
        GalleryStory(
          "git/pull-request/narrow", size: CGSize(width: 820, height: 900), chrome: true,
          fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482)
        },
        // No body: the muted line with Edit beside it, no card.
        GalleryStory(
          "git/pull-request/no-description", size: CGSize(width: 1180, height: 900), chrome: true,
          fixtures: GalleryFixtures.pullRequests(.noDescription), setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 488)
        },
        // The description's editor open on its markdown: Write / Preview, Save and Cancel.
        GalleryStory(
          "git/pull-request/editing", size: CGSize(width: 1180, height: 900), chrome: true,
          fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482, editingDescription: true)
        },
        // The merge box's Checks cell unfolded: in progress open, skipped and passed folded, Required tags.
        GalleryStory(
          "git/pull-request/checks", size: CGSize(width: 1180, height: 900), chrome: true,
          fixtures: GalleryFixtures.pullRequestChecks, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482, checksUnfolded: true)
        },
        // The Checks tab with nothing picked.
        GalleryStory(
          "git/pull-request/checks-tab", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequestChecks,
          setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482, routeTab: .checks)
        },
        // A check's run open beside the list, on its failing job, in Grove's run view.
        GalleryStory(
          "git/pull-request/check-run", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequestChecks,
          setup: { stage in
            await attach(stage)
            let vm = CIViewModel(repository: MockGitRepository())
            await vm.refresh()
            if let run = vm.runs.first(where: { $0.status == .failure }) {
              await vm.select(run)
              if let job = vm.detail.jobs.first(where: { $0.status == .failure }) { await vm.detail.selectJob(job) }
            }
            PullRequestRunPane.galleryModel = vm
          }
        ) {
          PullRequestDetailScreen(
            repo: "acme/luma", number: 482, routeTab: .checks,
            routeRun: (GalleryFixtures.pullRequestCheckRun, GalleryFixtures.pullRequestCheckJob))
        },
        GalleryStory(
          "git/pull-request-files", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482, initialTab: .files)
        },
        GalleryStory(
          "git/pull-request-commits", size: screen, chrome: true, fixtures: GalleryFixtures.pullRequests, setup: attach
        ) {
          PullRequestDetailScreen(repo: "acme/luma", number: 482, initialTab: .commits)
        },
      ]
    }

    private static func panel(
      _ id: String, worktree: Bool, view: GitRoute, scope: SessionDiffScope = .uncommitted, file: String? = nil,
      crossProject: Bool = false, pullRequest: Bool = false, branchStack: Bool = false
    ) -> GalleryStory {
      let sessionId = worktree ? GalleryGit.worktreeSessionId : GalleryGit.rootSessionId
      let path = worktree ? worktreePath : rootPath
      var fixtures = (crossProject
        ? GalleryFixtures.crossProjectGit(sessionId: sessionId, path: path)
        : GalleryFixtures.git(sessionId: sessionId, path: path))
        .merging(GalleryFixtures.pullRequests) { git, _ in git }
      if pullRequest { fixtures.merge(GalleryFixtures.gitPullRequest(sessionId: sessionId, path: path)) { _, pr in pr } }
      if branchStack { fixtures.merge(GalleryFixtures.gitBranchStack(sessionId: sessionId, path: path)) { _, stack in stack } }
      return GalleryStory(id, size: screen, chrome: true, fixtures: fixtures, setup: { stage in
        await attach(stage)
        if crossProject { await GalleryFixtures.loadCrossProject(stage.host) }
        await load(stage, sessionId: sessionId, view: view, scope: scope, file: file)
        if pullRequest { seedReview(stage, sessionId: sessionId) }
      }) {
        GitPanelStory(sessionId: sessionId, view: view)
      }
    }

    /// The git panel and the PR store read through the app's own `HostStore`.
    @MainActor
    static func attach(_ stage: GalleryStage) async {
      buildRepository()
      await stage.model.store.attach(stage.backend)
      await stage.host.loadSessions(repoRoot: GalleryGit.repoRoot)
    }

    /// Reads the repository before the shot: GroveKit's first refresh outlasts the render's settle.
    @MainActor
    private static func load(
      _ stage: GalleryStage, sessionId: String, view: GitRoute, scope: SessionDiffScope, file: String?
    ) async {
      guard let session = stage.host.session(id: sessionId),
        let workspace = await stage.model.git.open(session)
      else { return }
      workspace.visible = view
      await workspace.refreshAll()
      if let file, let entry = workspace.workingCopy.statusEntries.first(where: { $0.path == file }) {
        await workspace.workingCopy.select(entry)
      }
      await workspace.scopedDiff.loadStack()
      workspace.scopedDiff.scope = scope
      await workspace.scopedDiff.load()
      if case .timeline(let turnId) = view {
        await workspace.timeline.load()
        if let turn = workspace.timeline.timeline.turn(turnId) {
          workspace.timelineDiff.scope = .turn(turn.sessionTurn)
          await workspace.timelineDiff.load()
        }
      }
      await (workspace.visibleHistory ?? workspace.history).loadIfNeeded()
    }

    /// Two drafts on the first pushed file's added lines, as the scope's review would write them.
    @MainActor
    private static func seedReview(_ stage: GalleryStage, sessionId: String) {
      guard let workspace = stage.model.git.workspace(sessionId),
        let file = workspace.scopedDiff.files.first(where: { $0.diff?.hunks.isEmpty == false }),
        let hunk = file.diff?.hunks.first
      else { return }
      let store = stage.model.store
      store.reviews.clear(sessionId)
      let added = hunk.lines.indices.filter { hunk.lines[$0].type == .addition }
      let bodies = [
        "This import pulls the app feature into the generic screen: a circular dependency. Move it behind the screen's props.",
        "Name what this counts.",
      ]
      for (index, body) in zip([added.first, added.last].compactMap { $0 }, bodies) {
        guard
          var comment = DiffReviewAnchors.draft(
            path: file.path, hunk: hunk, indices: [index], side: .new, scope: workspace.scopedDiff.reviewScope)
        else { continue }
        comment.body = body
        store.reviews.add(comment, sessionId: sessionId)
      }
      workspace.scopedDiff.selected = file.path
    }

    @MainActor private static var built = false

    @MainActor
    private static func buildRepository() {
      guard !built else { return }
      built = true
      let process = Process()
      process.executableURL = URL(fileURLWithPath: "/bin/sh")
      process.arguments = ["-c", GalleryGit.script, "gallery-git", directory.path]
      try? process.run()
      process.waitUntilExit()
    }
  }

  private struct GitPanelStory: View {
    @Environment(HostStore.self) private var host
    let sessionId: String
    let view: GitRoute

    var body: some View {
      if let session = host.session(id: sessionId) {
        GitScreen(session: session, view: view).argusGitUI()
      }
    }
  }
#endif
