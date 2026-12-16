import Foundation

/// The merge box's answer to "can this merge?": the worst blocker as the headline, the
/// rest listed in the reason. Android's `PullRequestVerdict.kt` follows the same rules.
public struct PullRequestVerdict: Equatable, Sendable {
  public enum Kind: Sendable, Equatable {
    case conflicts, checksFailing, changesRequested, checksPending, reviewRequired, draft, ready, merged, closed
  }

  /// `merged` is GitHub's merged purple.
  public enum Tone: Sendable, Equatable { case danger, warning, muted, success, accent, merged }

  public enum Action: Sendable, Equatable {
    case resolveInSession, viewChecks, readyForReview, merge, deleteBranch, reopen
  }

  public var kind: Kind
  public var tone: Tone
  public var headline: String
  public var reason: String
  public var action: Action?

  /// Every blocker, worst first; the verdict leads with the first.
  struct Blocker {
    var kind: Kind
    var tone: Tone
    var headline: String
    var short: String
    var reason: String
    var action: Action?
  }

  public init(_ pr: PullRequestOverview) {
    if pr.merged {
      self.init(
        kind: .merged, tone: .merged, headline: "Merged into \(pr.baseRef)",
        reason: pr.headRefExists ? "The branch can be deleted." : "The branch was deleted.",
        action: pr.headRefExists ? .deleteBranch : nil)
      return
    }
    if pr.state == "CLOSED" {
      self.init(kind: .closed, tone: .muted, headline: "Closed without merge", reason: "Reopen it to carry on.", action: .reopen)
      return
    }
    let blockers = Self.blockers(pr)
    guard let first = blockers.first else {
      self.init(kind: .ready, tone: .success, headline: "Ready to merge", reason: "Nothing blocks merging.", action: .merge)
      return
    }
    let rest = blockers.dropFirst().map(\.short)
    self.init(
      kind: first.kind, tone: first.tone, headline: first.headline,
      reason: rest.isEmpty ? first.reason : "Also: \(rest.joined(separator: ", "))", action: first.action)
  }

  init(kind: Kind, tone: Tone, headline: String, reason: String, action: Action?) {
    self.kind = kind
    self.tone = tone
    self.headline = headline
    self.reason = reason
    self.action = action
  }

  static func blockers(_ pr: PullRequestOverview) -> [Blocker] {
    var out: [Blocker] = []
    if pr.mergeable == "CONFLICTING" {
      out.append(
        Blocker(
          kind: .conflicts, tone: .danger, headline: "Merge conflicts", short: "conflicts",
          reason: "Resolve the conflicts with \(pr.baseRef) before this can merge.", action: .resolveInSession))
    }
    let failing = pr.checks.filter { $0.tone == .danger }.count
    if failing > 0 {
      let text = failing == 1 ? "1 check failing" : "\(failing) checks failing"
      out.append(
        Blocker(
          kind: .checksFailing, tone: .danger, headline: text, short: text,
          reason: "Fix the failing checks before merging.", action: .viewChecks))
    }
    if pr.reviewDecision == "CHANGES_REQUESTED" {
      out.append(
        Blocker(
          kind: .changesRequested, tone: .danger, headline: "Changes requested", short: "changes requested",
          reason: "A reviewer asked for changes.", action: nil))
    }
    if let pending = ChecksSummary(pr.checks).pendingText {
      out.append(
        Blocker(
          kind: .checksPending, tone: .warning, headline: pending, short: pending.lowercased(),
          reason: "Waiting for checks to finish.", action: nil))
    }
    if pr.reviewDecision == "REVIEW_REQUIRED" {
      out.append(
        Blocker(
          kind: .reviewRequired, tone: .warning, headline: "Review required", short: "review required",
          reason: "At least one approving review is required.", action: nil))
    }
    if pr.isDraft {
      out.append(
        Blocker(
          kind: .draft, tone: .muted, headline: "Draft", short: "draft",
          reason: "Mark it ready for review when it's done.", action: .readyForReview))
    }
    return out
  }
}

/// The merge box's Checks cell.
public struct ChecksSummary: Equatable, Sendable {
  public var total: Int
  public var passed: Int
  public var failing: Int
  /// Required ones still running, or every running one when the repo requires none.
  public var pending: Int
  public var countsRequired: Bool

  public init(_ checks: [PullRequestOverview.Check]) {
    total = checks.count
    passed = checks.filter { $0.tone == .success }.count
    failing = checks.filter { $0.tone == .danger }.count
    let required = checks.contains(where: \.required)
    countsRequired = required
    pending = checks.filter { $0.tone == .pending && (!required || $0.required) }.count
  }

  public var pendingText: String? {
    guard pending > 0 else { return nil }
    return countsRequired ? "\(pending) required pending" : (pending == 1 ? "1 check pending" : "\(pending) checks pending")
  }

  public var label: String {
    if failing > 0 { return "\(failing) failing" }
    if let pendingText { return pendingText }
    return total > 0 ? "All \(total) passed" : "No checks"
  }

  public var progress: Double { total == 0 ? 0 : Double(passed) / Double(total) }
}

/// The merge box's Reviews and Comments cells.
public enum PullRequestCells {
  public static func reviews(_ pr: PullRequestOverview) -> String {
    let approved = pr.reviewers.filter { $0.state == .approved }.count
    let changes = pr.reviewers.filter { $0.state == .changesRequested }.count
    let requested = pr.reviewers.filter { $0.state == .requested }.count
    var parts: [String] = []
    if approved > 0 { parts.append(approved == 1 ? "1 approval" : "\(approved) approvals") }
    if changes > 0 { parts.append(changes == 1 ? "1 change requested" : "\(changes) changes requested") }
    if !parts.isEmpty { return parts.joined(separator: " · ") }
    return requested > 0 ? "\(requested) requested" : "No reviews"
  }

  public static func comments(_ pr: PullRequestOverview) -> String {
    if pr.unresolvedThreads > 0 { return "\(pr.unresolvedThreads) unresolved" }
    return pr.comments.count == 1 ? "1 comment" : "\(pr.comments.count) comments"
  }
}
