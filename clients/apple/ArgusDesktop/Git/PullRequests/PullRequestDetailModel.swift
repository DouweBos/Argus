import ArgusUI
import Foundation
import GroveKit
import Observation
import ArgusCore

/// One pull or merge request's full detail and diff from the host's code-host service,
/// and the writes (comment, merge, close) on it.
@MainActor
@Observable
final class PullRequestDetailModel {
  let repo: String
  let number: Int
  private(set) var detail: ArgusProtocol.PullRequestDetail?
  private(set) var loadError: String?
  private(set) var files: [FileDiff] = []
  private(set) var diffLoaded = false
  private(set) var diffError: String?
  /// The last write that failed, for the banner.
  var actionError: String?
  private(set) var busy: String?
  /// The previous visit, pinned on the first load so a refresh doesn't move the New divider.
  private(set) var lastVisit: Date?
  private var visitPinned = false
  /// GitHub's Viewed marks on the files, as the `gh` user.
  let viewed: ViewedFiles

  private let store: HostStore
  private let pullRequests: PullRequestsStore

  init(repo: String, number: Int, store: HostStore, pullRequests: PullRequestsStore) {
    self.repo = repo
    self.number = number
    self.store = store
    self.pullRequests = pullRequests
    viewed = ViewedFiles(scope: .pullRequest(repo: repo, number: number), host: store)
  }

  /// Split at the last slash: a GitLab project's groups all go in `owner`.
  private var owner: String { repo.split(separator: "/").dropLast().joined(separator: "/") }
  private var name: String { String(repo.split(separator: "/").last ?? "") }

  func load() async {
    guard let backend = store.backend else { return }
    do {
      detail = try await backend.request(
        ArgusProtocol.Commands.GetPullRequestDetail.self, .init(owner: owner, repo: name, number: Double(number)))
      loadError = nil
      if !visitPinned, let detail {
        visitPinned = true
        lastVisit = PullRequestOverview(detail).lastVisitedAt
        Task { await pullRequests.markVisited(repo: repo, number: number) }
      }
    } catch {
      loadError = HostStore.describe(error)
    }
    // A push since flips viewed files to changed; GitHub decides which.
    if diffLoaded { await viewed.load() }
  }

  /// The diff loads once, when the Files tab first shows.
  func loadDiffIfNeeded() async {
    guard !diffLoaded, let backend = store.backend else { return }
    defer { diffLoaded = true }
    async let marks: Void = viewed.load()
    do {
      let patch = try await backend.request(
        ArgusProtocol.Commands.GetPullRequestDiff.self, .init(owner: owner, repo: name, number: Double(number)))
      files = DiffParser.fileDiffs(patch: patch)
      diffError = nil
    } catch {
      diffError = HostStore.describe(error)
    }
    await marks
  }

  func comment(_ body: String) async -> Bool {
    busy = "Posting comment"
    defer { busy = nil }
    guard await pullRequests.comment(repo: repo, number: number, body: body) else {
      actionError = pullRequests.error
      return false
    }
    await load()
    return true
  }

  func merge(_ strategy: RemoteMergeStrategy, bypass: Bool = false) async {
    busy = "Merging"
    defer { busy = nil }
    if await pullRequests.merge(repo: repo, number: number, strategy: strategy, bypass: bypass) {
      actionError = nil
    } else {
      actionError = pullRequests.error
    }
    await load()
  }

  func close() async {
    guard let backend = store.backend else { return }
    busy = "Closing"
    defer { busy = nil }
    do {
      try await backend.request(
        ArgusProtocol.Commands.GhPrClose.self, .init(owner: owner, repo: name, number: Double(number)))
      actionError = nil
      MacTelemetry.capture(.pullRequestActed(action: .close))
      await pullRequests.refresh()
    } catch {
      actionError = "Couldn't close that pull request — \(HostStore.describe(error))"
      store.report(error, scope: "pull_requests")
    }
    await load()
  }

  /// Replaces the description; the failure comes back for the editor, nil when saved.
  func editDescription(_ body: String) async -> String? {
    guard let backend = store.backend else { return "Not connected to the host" }
    busy = "Saving description"
    defer { busy = nil }
    do {
      try await backend.request(
        ArgusProtocol.Commands.GhPrEditBody.self, .init(owner: owner, repo: name, number: Double(number), body: body))
    } catch {
      store.report(error, scope: "pull_requests")
      return "Couldn't save the description — \(HostStore.describe(error))"
    }
    await load()
    return nil
  }

  var overview: PullRequestOverview? { detail.map(PullRequestOverview.init) }

  /// One lifecycle write through the store, then a reload; its failure goes to the banner.
  private func run(_ label: String, _ write: () async -> Bool) async {
    busy = label
    defer { busy = nil }
    actionError = await write() ? nil : pullRequests.error
    await load()
  }

  func reopen() async { await run("Reopening") { await pullRequests.reopen(repo: repo, number: number) } }
  func markReady() async { await run("Marking ready") { await pullRequests.markReady(repo: repo, number: number) } }
  func deleteBranch() async {
    await run("Deleting branch") { await pullRequests.deleteBranch(repo: repo, number: number) }
  }

  func react(subjectId: String, content: Reaction.Content, reacted: Bool) async {
    if !(await pullRequests.toggleReaction(
      repo: repo, number: number, subjectId: subjectId, content: content, reacted: reacted))
    {
      actionError = pullRequests.error
    }
    await load()
  }

  /// The session the conflicts went to.
  func resolveConflicts() async -> String? {
    busy = "Starting a session"
    defer { busy = nil }
    let id = await pullRequests.resolveConflicts(repo: repo, number: number)
    if id == nil { actionError = pullRequests.error }
    return id
  }

  /// The head branch's session, made if there's none.
  func sessionOnHead() async -> String? {
    guard let detail, let root = detail.repoRoot, !root.isEmpty else { return nil }
    if let id = store.sessionsByRepo[root]?.first(where: { $0.kind != .projectRoot && $0.branch == detail.headRefName })?
      .id
    {
      return id
    }
    busy = "Starting a session"
    defer { busy = nil }
    let session = await store.createSession(
      repoRoot: root, branch: detail.headRefName, description: "PR #\(number): \(detail.title)\n\n\(detail.url)",
      useExistingBranch: true, baseBranch: detail.baseRefName)
    if session != nil { await store.loadSessions(repoRoot: root) }
    return session?.id
  }

  func openOnGitHub(_ url: String? = nil) {
    guard let url = url ?? detail?.url else { return }
    PullRequestLinks.open(url, store: store)
  }
}
