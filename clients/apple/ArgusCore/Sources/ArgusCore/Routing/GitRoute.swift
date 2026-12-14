import Foundation

/// A session's git sub-view: `/sessions/:sessionId/git/:gitView`, as in
/// `docs/routing.md`. Ref routes (`branches/:name`, `tags/:name`) show the
/// history filtered to that ref.
public enum GitRoute: Hashable, Sendable {
  case working
  /// The session branch's own commits against its base.
  case branch
  case history
  case stashes
  case reflog
  case conflicts
  /// History filtered to a branch; nil is the bare `/git/branches`, all branches.
  case branches(String?)
  case tags(String)
  case submodules
  case bisect
  case hooks
  case compare(left: String, right: String)
  case blame(path: String?, ref: String?)
  case settings
  case pullRequests
  /// The repository's GitHub Actions runs; `run` has one open, `job` that job's log.
  case actions(run: Int?, job: Int?)
  /// A workflow's definition at `ref` (a branch, tag or commit), read-only.
  case actionsWorkflowFile(path: String, ref: String)
  case branchesReview
  case interactiveRebase(from: String)
  /// The review guide: an agent-written tour of the branch's changes.
  case guide
  /// The session's agent turns, newest first, with one turn's diff open; nil is the newest.
  case timeline(turn: String?)

  /// The `:gitView` segment, never a ref name or a path — what telemetry may see.
  public var segment: String {
    switch self {
    case .working: "working"
    case .branch: "branch"
    case .history: "history"
    case .stashes: "stashes"
    case .reflog: "reflog"
    case .conflicts: "conflicts"
    case .branches(let name): name == nil ? "branches" : "branches/:branchName"
    case .tags: "tags/:tagName"
    case .submodules: "submodules"
    case .bisect: "bisect"
    case .hooks: "hooks"
    case .compare: "compare"
    case .blame: "blame"
    case .settings: "settings"
    case .pullRequests: "pull-requests"
    case .actions: "actions"
    case .actionsWorkflowFile: "actions/workflow-file"
    case .branchesReview: "branches-review"
    case .interactiveRebase: "interactive-rebase"
    case .guide: "guide"
    case .timeline: "timeline"
    }
  }

  /// The ref a history route is filtered to, if any.
  public var historyRef: String? {
    switch self {
    case .branches(let name): name
    case .tags(let name): name
    default: nil
    }
  }

  /// Ref routes render the history view.
  public var showsHistory: Bool {
    switch self {
    case .history, .branches, .tags: true
    default: false
    }
  }

  /// Views that only make sense on the project-root session, as in Electron.
  public var isProjectScope: Bool {
    switch self {
    case .history, .branches, .tags, .submodules, .bisect, .hooks, .settings, .pullRequests,
      .actions, .actionsWorkflowFile, .branchesReview:
      true
    default: false
    }
  }
}
