import ArgusKit
import Foundation

/// What a pull request's Overview does beyond commenting and merging. The host counts
/// these, so nothing is tracked here.
extension PullRequestsStore {
  private struct Target: Encodable {
    let repo: String
    let number: Int
  }

  /// Runs `method` and reloads the detail; false (with the banner set) when it failed.
  private func act(_ method: RemoteMethod, repo: String, number: Int, failure: String) async -> Bool {
    guard let backend = host.backend else { return false }
    do {
      try await backend.request(method, Target(repo: repo, number: number), as: IgnoredResult.self)
      await loadDetail(repo: repo, number: number)
      return true
    } catch {
      fail(failure, error)
      return false
    }
  }

  @discardableResult
  public func close(repo: String, number: Int) async -> Bool {
    let done = await act(.githubClosePullRequest, repo: repo, number: number, failure: "Couldn't close that pull request")
    if done { await refresh() }
    return done
  }

  @discardableResult
  public func reopen(repo: String, number: Int) async -> Bool {
    let done = await act(.githubReopenPullRequest, repo: repo, number: number, failure: "Couldn't reopen that pull request")
    if done { await refresh() }
    return done
  }

  @discardableResult
  public func markReady(repo: String, number: Int) async -> Bool {
    await act(.githubReadyPullRequest, repo: repo, number: number, failure: "Couldn't mark it ready for review")
  }

  @discardableResult
  public func deleteBranch(repo: String, number: Int) async -> Bool {
    await act(.githubDeletePullRequestBranch, repo: repo, number: number, failure: "Couldn't delete the branch")
  }

  /// Replaces the description and reloads the detail. The failure comes back rather than
  /// going to the banner, so the editor can show it and stay open.
  public func editDescription(repo: String, number: Int, body: String) async -> String? {
    guard let backend = host.backend else { return "Not connected to the host" }
    struct Params: Encodable {
      let repo: String
      let number: Int
      let body: String
    }
    do {
      try await backend.request(
        .githubEditPullRequestBody, Params(repo: repo, number: number, body: body), as: IgnoredResult.self)
      await loadDetail(repo: repo, number: number)
      return nil
    } catch {
      if !HostStore.isQuiet(error) { host.hooks.errorReported(error, "pull_requests") }
      return "Couldn't save the description — \(HostStore.describe(error))"
    }
  }

  /// `reacted`: the viewer has it now, so it comes off.
  @discardableResult
  public func toggleReaction(
    repo: String, number: Int, subjectId: String, content: Reaction.Content, reacted: Bool
  ) async -> Bool {
    guard let backend = host.backend else { return false }
    struct Params: Encodable {
      let repo: String
      let number: Int
      let subject_id: String
      let content: String
      let reacted: Bool
    }
    do {
      try await backend.request(
        .githubTogglePullRequestReaction,
        Params(repo: repo, number: number, subject_id: subjectId, content: content.rawValue, reacted: reacted),
        as: IgnoredResult.self)
      await loadDetail(repo: repo, number: number)
      return true
    } catch {
      fail("Couldn't react to that", error)
      return false
    }
  }

  /// The session the conflicts were handed to; nil when it couldn't start.
  public func resolveConflicts(repo: String, number: Int) async -> String? {
    guard let backend = host.backend else { return nil }
    struct Result: Decodable { let session_id: String }
    do {
      return try await backend.request(
        .githubResolvePullRequestConflicts, Target(repo: repo, number: number), as: Result.self
      ).session_id
    } catch {
      fail("Couldn't start a session for the conflicts", error)
      return nil
    }
  }

  /// So the next look's "New" divider starts here. Quiet: a host without it just shows none.
  public func markVisited(repo: String, number: Int) async {
    guard let backend = host.backend else { return }
    _ = try? await backend.request(
      .githubMarkPullRequestVisited, Target(repo: repo, number: number), as: IgnoredResult.self)
  }
}
