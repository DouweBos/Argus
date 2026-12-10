import ArgusCore
import Foundation
import GroveKit
import Observation

/// What the session's diff covers beyond the working copy: an agent turn, the whole branch or its pull request.
/// The host names the two commits; GroveKit diffs them like any comparison.
@MainActor
@Observable
final class ScopedDiffModel {
  var scope: SessionDiffScope = .uncommitted
  private(set) var turns: [SessionTurn] = []
  /// The branch stack the checkout belongs to; nil when it stands alone.
  private(set) var stack: SessionBranchStack?
  private(set) var files: [FileDiff] = []
  /// The commits `files` compare; nil until they load.
  private(set) var range: SessionDiffRange?
  private(set) var isLoading = false
  private(set) var errorMessage: String?
  /// The file the diff shows, kept across reloads while it's still changed.
  var selected: String?
  private var loadedScope: SessionDiffScope?
  private var loadId = 0

  private let sessionId: String
  private let repository: GitRepository
  private let host: HostStore

  init(sessionId: String, repository: GitRepository, host: HostStore) {
    self.sessionId = sessionId
    self.repository = repository
    self.host = host
  }

  /// The turn on screen, numbered; nil outside the turn scopes or before the turns load.
  var turn: SessionTurn? { scope.turn(in: turns) }

  /// The session's open or draft pull request, which the pull request scope shows as pushed.
  var pullRequest: RemoteSessionPullRequest? { host.session(id: sessionId)?.reviewablePullRequest }

  /// A pull request's comments name its number and the pushed head they were written on.
  var reviewScope: String {
    guard scope == .pullRequest else { return scope.reviewScope(in: turns) }
    return SessionDiffScope.pullRequestReviewScope(number: pullRequest?.number, headSha: range?.to)
  }

  func pick(_ scope: SessionDiffScope) {
    guard scope != self.scope else { return }
    self.scope = scope
    host.trackDiffScope(scope)
  }

  /// Reads the stack again; a scope on a stack that's gone falls back to the whole branch.
  func loadStack() async {
    guard (host.session(id: sessionId)?.stackLayers ?? 0) > 1 else {
      stack = nil
      dropStackScope()
      return
    }
    do { stack = try await host.loadBranchStack(sessionId: sessionId) } catch { return }
    dropStackScope()
  }

  private func dropStackScope() {
    switch scope {
    case .stack where stack == nil: scope = .branch
    case .layer(let branch) where stack?.layer(branch) == nil: scope = stack == nil ? .branch : .stack
    default: break
    }
  }

  func loadTurns() async {
    guard let loaded = try? await host.loadSessionTurns(sessionId: sessionId) else { return }
    turns = loaded
    // A rewind can take the picked turn with it.
    if case .turn(let picked) = scope, !loaded.contains(where: { $0.checkpointId == picked.checkpointId }) {
      scope = .lastTurn
    }
  }

  /// Reads the scope's files again; a refresh of the same scope keeps the last ones on screen.
  func load() async {
    let scope = scope
    guard scope != .uncommitted else { return }
    loadId += 1
    let id = loadId
    if loadedScope != scope {
      files = []
      range = nil
      loadedScope = scope
    }
    isLoading = true
    errorMessage = nil
    await loadTurns()
    do {
      let diffs: [FileDiff]
      let compared = try await host.diffRange(sessionId: sessionId, scope: scope)
      if let range = compared {
        diffs = try await repository.diff(from: range.from, to: range.to)
      } else {
        diffs = []
      }
      guard id == loadId else { return }
      files = diffs
      range = compared
    } catch {
      guard id == loadId else { return }
      files = []
      errorMessage = HostStore.describe(error)
    }
    isLoading = false
  }
}
