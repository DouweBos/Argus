import Foundation

/// The Overview's timeline: comments and reviews as cards, commits as rows on the rail
/// at their time, and a "New" divider above the first entry since the last look.
public struct PullRequestTimeline: Equatable, Sendable {
  public enum Filter: String, CaseIterable, Sendable, Identifiable {
    case all, unresolved, mine
    public var id: String { rawValue }
    public var title: String {
      switch self {
      case .all: "All"
      case .unresolved: "Unresolved"
      case .mine: "Mine"
      }
    }
  }

  public enum Entry: Equatable, Sendable, Identifiable {
    case comment(PullRequestOverview.Comment)
    /// Consecutive commits, which stay together on the rail.
    case commits([PullRequestOverview.Commit])
    /// Sits above the first entry newer than the last look.
    case newDivider

    public var id: String {
      switch self {
      case .comment(let c): "c:\(c.id)"
      case .commits(let commits): "k:\(commits.first?.oid ?? "")"
      case .newDivider: "new"
      }
    }
  }

  public var entries: [Entry]

  /// `lastVisit` is pinned by the caller when the screen opens, so a refresh doesn't move the divider.
  public init(_ pr: PullRequestOverview, filter: Filter = .all, lastVisit: Date?) {
    enum Item {
      case comment(PullRequestOverview.Comment)
      case commit(PullRequestOverview.Commit)
      var date: Date? {
        switch self {
        case .comment(let c): c.createdAt
        case .commit(let c): c.date
        }
      }
    }
    let comments: [PullRequestOverview.Comment] =
      switch filter {
      case .all: pr.comments
      case .unresolved: pr.comments.filter(\.isUnresolved)
      case .mine: pr.comments.filter { $0.author?.login != nil && $0.author?.login == pr.viewerLogin }
      }
    var items = comments.map(Item.comment)
    if filter == .all { items += pr.commits.map(Item.commit) }
    // Stable: a comment and a commit at the same instant keep comments first.
    let sorted = items.enumerated().sorted { a, b in
      let da = a.element.date ?? .distantPast
      let db = b.element.date ?? .distantPast
      return da == db ? a.offset < b.offset : da < db
    }.map(\.element)

    var out: [Entry] = []
    var run: [PullRequestOverview.Commit] = []
    var dividerPlaced = lastVisit == nil
    for item in sorted {
      if !dividerPlaced, let date = item.date, let lastVisit, date > lastVisit {
        if !run.isEmpty {
          out.append(.commits(run))
          run = []
        }
        out.append(.newDivider)
        dividerPlaced = true
      }
      switch item {
      case .commit(let commit): run.append(commit)
      case .comment(let comment):
        if !run.isEmpty {
          out.append(.commits(run))
          run = []
        }
        out.append(.comment(comment))
      }
    }
    if !run.isEmpty { out.append(.commits(run)) }
    entries = out
  }

  /// The sidebar's Activity line: what others said and what was pushed since the last look.
  public static func activity(_ pr: PullRequestOverview, lastVisit: Date?) -> String {
    guard let lastVisit else { return "First visit" }
    let comments = pr.comments.filter {
      ($0.createdAt ?? .distantPast) > lastVisit && $0.author?.login != pr.viewerLogin
    }.count
    let commits = pr.commits.filter { ($0.date ?? .distantPast) > lastVisit }.count
    var parts: [String] = []
    if comments > 0 { parts.append(comments == 1 ? "1 new comment" : "\(comments) new comments") }
    if commits > 0 { parts.append(commits == 1 ? "1 new commit" : "\(commits) new commits") }
    return parts.isEmpty ? "No new activity" : parts.joined(separator: " · ")
  }
}
