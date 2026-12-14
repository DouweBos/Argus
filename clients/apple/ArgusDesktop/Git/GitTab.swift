import ArgusCore
import ArgusUI
import Foundation

/// A git panel view as its pill bar shows it, Grove's `RepositoryTab`. Each
/// maps onto a `GitRoute`; the bar only navigates.
enum GitTab: Hashable {
  case changes, branch, history, stashes, pullRequests, actions, branchesReview, conflicts
  case reflog, blame, bisect, hooks, submodules, settings, guide, timeline
  /// Opened from a ref's or commit's menu, never from the bar; a tab while open.
  case compare, interactiveRebase

  /// Always shown; the rest live in the More menu and get a tab only while open.
  static func primary(isProject: Bool) -> [GitTab] {
    isProject
      ? [.changes, .history, .stashes, .pullRequests, .actions, .branchesReview]
      : [.changes, .branch, .timeline, .guide, .stashes]
  }

  static func secondary(isProject: Bool) -> [GitTab] {
    isProject ? [.timeline, .reflog, .blame, .bisect, .hooks, .submodules, .settings] : [.reflog, .blame]
  }

  /// Ref routes are filtered history, so they keep History lit, as in Grove.
  init(route: GitRoute) {
    switch route {
    case .working: self = .changes
    case .branch: self = .branch
    case .history, .branches, .tags: self = .history
    case .stashes: self = .stashes
    case .pullRequests: self = .pullRequests
    case .actions, .actionsWorkflowFile: self = .actions
    case .branchesReview: self = .branchesReview
    case .conflicts: self = .conflicts
    case .reflog: self = .reflog
    case .blame: self = .blame
    case .bisect: self = .bisect
    case .hooks: self = .hooks
    case .submodules: self = .submodules
    case .settings: self = .settings
    case .compare: self = .compare
    case .interactiveRebase: self = .interactiveRebase
    case .guide: self = .guide
    case .timeline: self = .timeline
    }
  }

  /// Where picking the tab goes; nil for the views only a ref or commit opens.
  var route: GitRoute? {
    switch self {
    case .changes: .working
    case .branch: .branch
    case .history: .history
    case .stashes: .stashes
    case .pullRequests: .pullRequests
    case .actions: .actions(run: nil, job: nil)
    case .branchesReview: .branchesReview
    case .conflicts: .conflicts
    case .reflog: .reflog
    case .blame: .blame(path: nil, ref: nil)
    case .bisect: .bisect
    case .hooks: .hooks
    case .submodules: .submodules
    case .settings: .settings
    case .guide: .guide
    case .timeline: .timeline(turn: nil)
    case .compare, .interactiveRebase: nil
    }
  }

  var title: String {
    switch self {
    case .changes: "Changes"
    case .branch: "Branch"
    case .history: "History"
    case .stashes: "Stashes"
    case .pullRequests: "Pull Requests"
    case .actions: "Actions"
    case .branchesReview: "Branches Review"
    case .conflicts: "Conflicts"
    case .reflog: "Reflog"
    case .blame: "Blame"
    case .bisect: "Bisect"
    case .hooks: "Hooks"
    case .submodules: "Submodules"
    case .settings: "Settings"
    case .compare: "Compare"
    case .interactiveRebase: "Interactive Rebase"
    case .guide: "Guide"
    case .timeline: "Timeline"
    }
  }

  var symbol: String {
    switch self {
    case .changes: "tray"
    case .branch: "arrow.triangle.branch"
    case .history: "clock"
    case .stashes: "tray.2"
    case .pullRequests: "arrow.triangle.pull"
    case .actions: "play.circle"
    case .branchesReview: "checklist"
    case .conflicts: "exclamationmark.triangle"
    case .reflog: "clock.arrow.circlepath"
    case .blame: "person.text.rectangle"
    case .bisect: "scope"
    case .hooks: "link"
    case .submodules: "shippingbox"
    case .settings: "gearshape"
    case .compare: "arrow.left.arrow.right"
    case .interactiveRebase: "list.number"
    case .guide: "map"
    case .timeline: Icon.timeline
    }
  }
}
