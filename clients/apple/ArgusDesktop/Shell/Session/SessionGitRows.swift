import AppKit
import ArgusCore
import ArgusUI
import GroveKit
import SwiftUI

/// In-flight git actions, offered PR links and merge blockers, by session: the
/// card outlives a switch to another session, and lists every repository of a cross-project one.
@MainActor @Observable
final class ContextCardGitState {
  var pushing: Set<String> = []
  var pulling: Set<String> = []
  var merging: Set<String> = []
  var pullRequestURLs: [String: URL] = [:]
  /// Why the host would refuse a merge into the base branch; empty means it would go through.
  var mergeBlockers: [String: [String]] = [:]
}

/// One session's git rows in the context card: its branch, pulling and pushing,
/// merging or its pull request, its stack and its changes. A cross-project
/// session shows one of these per repository, each acting on its own session.
struct SessionGitRows: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  let session: RemoteSession
  let state: ContextCardGitState
  @State private var renamingBranch = false
  /// For the branch row's switcher.
  @State private var localBranches: [String] = []

  private var git: RemoteGitStatus? { store.gitStatusBySession[session.id] }
  private var ready: Bool { session.status == .ready && !session.isUnavailable }
  private var branch: String { git?.branch ?? session.branch }
  private var linked: Bool { session.isLinkedRepo }
  private var repoName: String { (session.repoRoot as NSString).lastPathComponent }
  private var pushing: Bool { state.pushing.contains(session.id) }
  private var pulling: Bool { state.pulling.contains(session.id) }
  private var merging: Bool { state.merging.contains(session.id) }
  private var mergeBlockers: [String] { state.mergeBlockers[session.id] ?? [] }
  private var merged: Bool { store.mergedSessionIds.contains(session.id) }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      branchRow
      if ready, !linked, session.kind == .worktree || session.kind == .projectRoot { BranchStackRows(session: session) }
      if ready, (git?.behind ?? 0) > 0 || pulling { pullRow }
      if ready, session.pushLocked != true { pushRow }
      // Merged, the session's work is done: offer to clean it up instead.
      if merged {
        deleteRow
      } else if let pr = session.pullRequest, pr.isOpen {
        // An open PR is where the branch lands, so it replaces merging locally.
        pullRequestRow(pr)
      } else if ready, session.kind == .worktree, session.baseBranch != nil, session.mergeLocked != true {
        mergeRow
      }
      // Stacks are a single repository's: none on any repository of a cross-project session.
      if ready, !linked, session.linkedRepos?.isEmpty != false, session.kind == .worktree, session.compareGroup == nil, !merged {
        StackContextRows(session: session)
      }
      if ready { changesRow }
    }
    .argusSheet(isPresented: $renamingBranch) { RenameBranchSheet(session: session) }
    .task(id: ready ? "\(session.id):\(branch)" : nil) {
      guard ready else { return }
      localBranches = await model.localBranches(repoRoot: session.repoRoot) ?? localBranches
    }
    .liveRefresh(enabled: ready, every: .seconds(10)) {
      await store.loadGitStatus(sessionId: session.id)
      // What blocks the merge is the base checkout's edits, which this session's status never sees change.
      if !mergeBlockers.isEmpty {
        state.mergeBlockers[session.id] = await store.mergeBlockers(sessionId: session.id)
      }
    }
    .task(id: !ready || session.kind != .worktree ? nil : "\(session.id):\(git?.dirtyCount ?? 0):\(git?.ahead ?? 0)") {
      guard ready, session.kind == .worktree else { return }
      state.mergeBlockers[session.id] = await store.mergeBlockers(sessionId: session.id)
    }
  }

  private func capture(_ action: MacTelemetryEvent.ContextCardAction) {
    MacTelemetry.capture(.contextCardUsed(action: action, linkedRepo: linked))
  }

  // MARK: Rows

  private var branchRow: some View {
    ContextSplitRow {
      capture(.branch)
      model.navigate(.sessionGit(id: session.id, view: session.kind == .worktree ? .branch : .history))
    } row: {
      ContextCardRow(icon: Icon.branch, title: branch)
    } menu: {
      ChromeMenuItem("Show Branch History", icon: .symbol(Icon.history)) {
        model.navigate(.sessionGit(id: session.id, view: .branches(branch)))
      }
      if session.kind == .worktree {
        ChromeMenuItem("Rename Branch", icon: .symbol(Icon.pencil)) { renamingBranch = true }
      }
      ChromeMenuItem("Copy Branch Name", icon: .symbol(Icon.copy)) { Clipboard.copy(branch) }
      // A worktree session switches only between its stack's layers, in the rows below.
      if session.kind == .projectRoot, localBranches.count > 1 {
        ChromeMenuEntry.header("Switch Branch")
        for candidate in localBranches {
          ChromeMenuItem(candidate, checked: candidate == branch) {
            guard candidate != branch else { return }
            capture(.switchBranch)
            Task { await model.switchBranch(session, to: candidate) }
          }
        }
      }
    }
    .help(session.baseBranch.map { "\(session.branch) from \($0)" } ?? session.branch)
  }

  private var pullRow: some View {
    let behind = git?.behind ?? 0
    return Button {
      pull()
    } label: {
      ContextCardRow(icon: "icloud.and.arrow.down", title: pulling ? "Pulling" : "Pull") {
        if behind > 0 {
          Text("↓\(behind)").font(.scaled(size: 11).monospacedDigit()).foregroundStyle(theme.textSecondary)
        }
      }
    }
    .buttonStyle(ContextRowButtonStyle())
    .disabled(pulling)
    .help("Pull \(behind) commit\(behind == 1 ? "" : "s") from \(git?.upstream ?? "upstream")")
  }

  @ViewBuilder private var pushRow: some View {
    let ahead = Int(git?.ahead ?? 0)
    Button {
      push()
    } label: {
      ContextCardRow(icon: "icloud.and.arrow.up", title: pushing ? "Pushing" : "Push", muted: ahead == 0) {
        if ahead > 0 {
          Text("↑\(ahead)").font(.scaled(size: 11).monospacedDigit()).foregroundStyle(theme.textSecondary)
        }
      }
    }
    .buttonStyle(ContextRowButtonStyle())
    .disabled(pushing)
    .help(git?.upstream.map { ahead > 0 ? "Push \(ahead) commit\(ahead == 1 ? "" : "s") to \($0)" : "Up to date with \($0)" }
      ?? "Publish the branch")
    if let pullRequestURL = state.pullRequestURLs[session.id] {
      Button {
        NSWorkspace.shared.open(pullRequestURL)
        state.pullRequestURLs[session.id] = nil
      } label: {
        ContextCardRow(icon: "arrow.triangle.pull", title: "Create Pull Request")
      }
      .buttonStyle(ContextRowButtonStyle())
    }
  }

  private var mergeRow: some View {
    let base = session.baseBranch ?? "base"
    return Button {
      Task { await merge(into: base) }
    } label: {
      ContextCardRow(icon: Icon.merge, title: merging ? "Merging" : "Merge into \(base)", muted: !mergeBlockers.isEmpty)
    }
    .buttonStyle(ContextRowButtonStyle())
    .disabled(merging || !mergeBlockers.isEmpty)
    .help(mergeBlockers.isEmpty ? "Merge this branch into \(base)" : mergeBlockers.joined(separator: "\n"))
  }

  private var deleteRow: some View {
    Button {
      capture(.deleteSession)
      model.deletingSession = session
    } label: {
      ContextCardRow(icon: Icon.trash, title: "Delete Session")
    }
    .buttonStyle(ContextRowButtonStyle())
    .help("Merged into \(session.baseBranch ?? "base"). Delete the session and its worktree")
  }

  private func pullRequestRow(_ pr: RemoteSessionPullRequest) -> some View {
    ContextSplitRow {
      capture(.pullRequest)
      if let url = URL(string: pr.url) { openURL(url) }
    } row: {
      ContextCardRow(
        icon: Icon.pullRequest,
        title: (PullRequestLabels.isGitLab(pr.url) ? "Merge Request " : "Pull Request ")
          + PullRequestLabels.ref(number: pr.number, url: pr.url)
      ) {
        if pr.state == .draft {
          Text("Draft").font(.scaled(size: 11)).foregroundStyle(theme.textSecondary)
        }
      }
    } menu: {
      if let remote = model.sessionPullRequest(session) {
        ChromeMenuItem("Show in Argus", icon: .symbol(Icon.pullRequest)) {
          capture(.pullRequest)
          model.navigate(.pullRequest(repo: remote.repo, number: remote.number))
        }
      }
      ChromeMenuItem("Copy Link", icon: .symbol(Icon.copy)) { Clipboard.copy(pr.url) }
    }
    .help("\(PullRequestLabels.openOn(pr.url)): \(PullRequestLabels.ref(number: pr.number, url: pr.url))")
  }

  private var changesRow: some View {
    Button {
      capture(.changes)
      // The side panel's Diff keeps the chat in view; it shows the routed session, so another repo's row uses the git view.
      if session.id == model.route.sessionId, model.panelKindAvailable(.diff) {
        model.focusPanelTab(.diff, via: .contextCard)
      } else {
        model.navigate(.sessionGit(id: session.id, view: .working))
      }
    } label: {
      ContextCardRow(icon: Icon.file, title: "Changes") {
        if let additions = git?.diffAdditions, let deletions = git?.diffDeletions,
          ChangeCounts.hasChanges(additions: Int(additions), deletions: Int(deletions))
        {
          ChangeCounts(additions: Int(additions), deletions: Int(deletions))
        } else if let dirty = git?.dirtyCount, dirty > 0 {
          Text("\(Int(dirty))").font(.scaled(size: 11).monospacedDigit()).foregroundStyle(theme.textSecondary)
        }
      }
    }
    .buttonStyle(ContextRowButtonStyle())
    .help("Show the changes in the side panel")
  }

  // MARK: Actions

  private func push() {
    capture(.push)
    let id = session.id
    state.pushing.insert(id)
    Task {
      defer { state.pushing.remove(id) }
      guard let workspace = await model.git.ready(session) else {
        let result = await store.push(sessionId: id)
        state.pullRequestURLs[id] = result?.pr_url.flatMap(URL.init(string:))
        return
      }
      // Through the git workspace, so a rejection gets the banner the menu's push gets, Pull Then Push included.
      workspace.willPush(pushCommand)
      let result = try? await workspace.sendShowingFailure(
        ArgusProtocol.Methods.SessionsPush.self, .init(sessionId: id), label: "Pushing", track: .push)
      state.pullRequestURLs[id] = result?.prUrl.flatMap(URL.init(string:))
      if result == nil { model.gitNotice = GitNotice(sessionId: id) }
    }
  }

  /// What the host's push does, for the banner's fixes to repeat: the upstream, or publishing the branch.
  private var pushCommand: GitCommand {
    if let upstream = git?.upstream, let slash = upstream.firstIndex(of: "/") {
      return .push(
        remote: String(upstream[..<slash]), branch: String(upstream[upstream.index(after: slash)...]),
        forceWithLease: false, setUpstream: false, options: PushOptions())
    }
    return .push(remote: "origin", branch: session.branch, forceWithLease: false, setUpstream: true, options: PushOptions())
  }

  /// Fast-forwards when there's nothing local; otherwise rebases the unpushed commits onto upstream.
  private func pull() {
    capture(.pull)
    let id = session.id
    state.pulling.insert(id)
    let strategy = HostStore.PullStrategy.catchingUp(git)
    Task {
      defer { state.pulling.remove(id) }
      guard let workspace = await model.git.ready(session) else {
        _ = await store.pullCurrent(sessionId: id, strategy: strategy)
        return
      }
      let params = ArgusProtocol.MethodsTypes.SessionsPullParams(
        sessionId: id, strategy: .init(rawValue: strategy.rawValue))
      if (try? await workspace.sendShowingFailure(
        ArgusProtocol.Methods.SessionsPull.self, params, label: "Pulling", track: .pull)) == nil
      {
        model.gitNotice = GitNotice(sessionId: id)
      }
    }
  }

  /// Squashing rewrites the commits the agent wrote, so it's asked rather than assumed.
  /// A merge that would conflict offers an agent to rebase and resolve it instead.
  private func merge(into base: String) async {
    let id = session.id
    let conflicts = await store.mergeConflicts(sessionId: id)
    if !conflicts.isEmpty { return await offerConflictFix(conflicts, base: base) }
    guard
      let choice = await GitDialogs.choose(
        "Merge \(linked ? "\(repoName) " : "")into \(base)?",
        message: "Uncommitted changes are committed first. A conflict stops the merge.",
        buttons: [HostStore.MergeStrategy.keep.label, HostStore.MergeStrategy.squash.label])
    else { return }
    capture(.merge)
    state.merging.insert(id)
    defer { state.merging.remove(id) }
    _ = await store.mergeIntoBase(sessionId: id, strategy: choice == 0 ? .keep : .squash)
    await store.loadGitStatus(sessionId: id)
    state.mergeBlockers[id] = await store.mergeBlockers(sessionId: id)
  }

  private func offerConflictFix(_ files: [String], base: String) async {
    let id = session.id
    let shown = files.prefix(6).joined(separator: "\n")
    let more = files.count > 6 ? "\nand \(files.count - 6) more" : ""
    let what = linked ? "\(repoName)'s session" : "this session"
    guard
      await GitDialogs.choose(
        "\(files.count == 1 ? "1 file conflicts" : "\(files.count) files conflict") with \(base)",
        message: "\(shown)\(more)\n\nAn agent can rebase \(what) onto \(base) and resolve them. You merge once it's done.",
        buttons: ["Rebase with an Agent"]) == 0,
      let agentId = await store.fixConflicts(sessionId: id)
    else { return }
    model.navigate(.session(id: id, agentId: agentId))
  }
}

/// A repository's name above its git rows on a cross-project session's card,
/// with where it stands when that's worth a glance: setting up, in conflict.
struct ContextCardRepoHeader: View {
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  let repo: CrossProjectRepo

  var body: some View {
    let conflicts = Int(store.gitStatusBySession[repo.sessionId]?.conflictCount ?? 0)
    HStack(spacing: 6) {
      ProjectBadge(repo.name, key: repo.repoRoot, size: 14)
      Text(repo.name)
        .font(.scaled(size: 11, weight: .semibold))
        .foregroundStyle(theme.textSecondary)
        .lineLimit(1)
        .truncationMode(.middle)
      Spacer(minLength: 4)
      if conflicts > 0 {
        Badge(label: conflicts == 1 ? "1 conflict" : "\(conflicts) conflicts", tone: .warning)
      } else if repo.session.map({ $0.status == .ready && !$0.isUnavailable }) != true,
        let state = CrossProjectRepoList.state(repo)
      {
        Badge(label: state.label, tone: state.tone)
      }
    }
    .padding(.horizontal, 7)
    .padding(.top, 4)
    .frame(height: TextScale.shared(24))
    .accessibilityElement(children: .combine)
  }
}
