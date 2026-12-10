import ArgusKit
import Foundation

/// One prompt an agent ran in a session; its diff is what that prompt changed.
public struct SessionTurn: Decodable, Hashable, Identifiable, Sendable {
  /// 1-based, oldest first, across every agent in the session.
  public let number: Int
  public let checkpointId: String
  public let agentId: String
  /// The prompt's first line, cut short.
  public let prompt: String
  public let timestamp: Double

  public var id: String { checkpointId }

  enum CodingKeys: String, CodingKey {
    case number, prompt, timestamp
    case checkpointId = "checkpoint_id"
    case agentId = "agent_id"
  }

  public init(number: Int, checkpointId: String, agentId: String, prompt: String, timestamp: Double) {
    self.number = number
    self.checkpointId = checkpointId
    self.agentId = agentId
    self.prompt = prompt
    self.timestamp = timestamp
  }
}

/// What a session's diff covers: the working copy, one agent turn, the whole branch, its pull request as pushed,
/// or its branch stack (whole, or one layer).
public enum SessionDiffScope: Hashable, Sendable {
  case uncommitted
  case lastTurn
  case turn(SessionTurn)
  case branch
  /// Base to the pull request's head commit: what reviewers and CI see, not the worktree since.
  case pullRequest
  /// Every layer of the branch stack, from where its bottom left the trunk.
  case stack
  /// One stack layer's own commits, on top of its parent.
  case layer(String)

  public var title: String {
    switch self {
    case .uncommitted: "Uncommitted"
    case .lastTurn: "Last Turn"
    case .turn(let turn): "Turn \(turn.number)"
    case .branch: "Whole Branch"
    case .pullRequest: "Pull Request"
    case .stack: "Whole Stack"
    case .layer(let branch): branch
    }
  }

  /// The stack layer it shows; nil outside the layer scope.
  public var layerBranch: String? {
    if case .layer(let branch) = self { return branch }
    return nil
  }

  /// The turn it shows, picked out of `turns`: the latest for `.lastTurn`.
  public func turn(in turns: [SessionTurn]) -> SessionTurn? {
    switch self {
    case .lastTurn: turns.last
    case .turn(let turn): turns.first { $0.checkpointId == turn.checkpointId }
    case .uncommitted, .branch, .pullRequest, .stack, .layer: nil
    }
  }

  /// How a review comment names what it was written against. A number, not "last", since more turns may follow.
  public func reviewScope(in turns: [SessionTurn]) -> String {
    switch self {
    case .uncommitted: "uncommitted changes"
    case .branch: "changes on the whole branch"
    case .pullRequest: "pull request as pushed"
    case .stack: Self.stackReviewScope
    case .layer(let branch): "changes on stack layer `\(branch)`"
    case .lastTurn, .turn: turn(in: turns).map { "changes from turn \($0.number)" } ?? "changes from the last turn"
    }
  }

  /// How whole-stack comments name their scope; the agent finds each one's layer itself.
  public static let stackReviewScope = "changes on the whole branch stack"

  /// What a pull request's comments say they're about: `pull request #482 at 1a2b3c4`.
  public static func pullRequestReviewScope(number: Int?, headSha: String?) -> String {
    "pull request" + (number.map { " #\($0)" } ?? "") + (headSha.map { " at \($0.prefix(7))" } ?? " as pushed")
  }

  /// The scope as one route-friendly string: `working`, `branch`, `pull_request`, `turn` (the latest) or `turn:<checkpoint>`.
  public var mode: String {
    switch self {
    case .uncommitted: "working"
    case .branch: "branch"
    case .pullRequest: "pull_request"
    case .lastTurn: "turn"
    case .turn(let turn): "turn:\(turn.checkpointId)"
    case .stack: "stack"
    case .layer(let branch): "layer:\(branch)"
    }
  }

  /// Reads `mode` back, finding a pinned turn in `turns`; one that's gone reads as the last turn.
  public init(mode: String, turns: [SessionTurn]) {
    switch mode {
    case "working": self = .uncommitted
    case "branch": self = .branch
    case "pull_request": self = .pullRequest
    case "stack": self = .stack
    case _ where mode.hasPrefix("layer:"): self = .layer(String(mode.dropFirst("layer:".count)))
    default:
      let id = mode.hasPrefix("turn:") ? String(mode.dropFirst("turn:".count)) : nil
      self = turns.first { $0.checkpointId == id }.map { .turn($0) } ?? .lastTurn
    }
  }

  /// A turn, a push or a stack scope: a look at commits rather than the tree, so it keeps no viewed marks.
  public static func isLookBack(mode: String) -> Bool {
    mode.hasPrefix("turn") || mode == "pull_request" || mode == "stack" || mode.hasPrefix("layer:")
  }

  /// `sessions.diff`'s mode, turn and stack layer for a `mode` string, without needing the turns.
  public static func wire(mode: String) -> (mode: String, checkpointId: String?, branch: String?) {
    if mode.hasPrefix("turn:") { return ("turn", String(mode.dropFirst("turn:".count)), nil) }
    if mode.hasPrefix("layer:") { return ("layer", nil, String(mode.dropFirst("layer:".count))) }
    return (mode, nil, nil)
  }

  /// For telemetry: which kind of scope, never which turn.
  public var kind: StoreEvent.DiffScopeKind {
    switch self {
    case .uncommitted: .uncommitted
    case .lastTurn: .lastTurn
    case .turn: .turn
    case .branch: .branch
    case .pullRequest: .pullRequest
    case .stack: .stack
    case .layer: .layer
    }
  }
}

/// The two commits a scoped diff compares; `moved` when a pull request's worktree has gone past its pushed head.
public struct SessionDiffRange: Hashable, Sendable {
  public let from: String
  public let to: String
  public let moved: Bool

  public init(from: String, to: String, moved: Bool = false) {
    self.from = from
    self.to = to
    self.moved = moved
  }
}

/// A scoped diff's text; for a pull request, the pushed head it ends at and whether the worktree has moved past it.
public struct ScopedDiff: Hashable, Sendable {
  public let diff: String
  public let headSha: String?
  public let moved: Bool

  public init(diff: String, headSha: String? = nil, moved: Bool = false) {
    self.diff = diff
    self.headSha = headSha
    self.moved = moved
  }
}

extension RemoteSession {
  /// The pull request the Changes view can show as pushed: an open or draft one.
  public var reviewablePullRequest: RemoteSessionPullRequest? {
    pullRequest?.isOpen == true ? pullRequest : nil
  }
}
