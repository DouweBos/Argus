import Foundation

/// One pull request as its Overview reads it, whichever wire it came over: the Mac's
/// `get_pull_request_detail` or the phone's `github.pull_request`.
public struct PullRequestOverview: Equatable, Sendable {
  public struct Person: Equatable, Sendable, Identifiable {
    public var login: String
    public var avatarURL: URL?
    public var id: String { login }

    public init(login: String, avatarURL: URL? = nil) {
      self.login = login
      self.avatarURL = avatarURL
    }
  }

  public enum ReviewerState: String, Sendable {
    case approved = "APPROVED"
    case changesRequested = "CHANGES_REQUESTED"
    case commented = "COMMENTED"
    case dismissed = "DISMISSED"
    case requested = "REQUESTED"
  }

  public struct Reviewer: Equatable, Sendable, Identifiable {
    public var person: Person
    public var state: ReviewerState
    public var id: String { person.login }
  }

  public struct TextBlock: Equatable, Sendable {
    public var isDetails: Bool
    public var summary: String?
    public var markdown: String

    public init(isDetails: Bool = false, summary: String? = nil, markdown: String) {
      self.isDetails = isDetails
      self.summary = summary
      self.markdown = markdown
    }
  }

  public struct Link: Equatable, Sendable, Identifiable {
    public var number: Int
    public var title: String
    /// `OPEN` | `CLOSED` | `MERGED`.
    public var state: String
    public var isDraft: Bool
    public var url: String
    public var repo: String
    public var id: String { "\(repo)#\(number)" }
  }

  public struct LinkedIssue: Equatable, Sendable, Identifiable {
    public var isLinear: Bool
    public var identifier: String
    public var title: String?
    public var url: String
    public var argusURL: String?
    public var id: String { identifier }
  }

  public struct Check: Equatable, Sendable {
    public var name: String
    public var status: String?
    public var conclusion: String?
    public var required: Bool

    /// Green, red, still going, or neither — as everywhere else checks show.
    public var tone: CheckTone {
      switch conclusion?.lowercased() {
      case "success", "neutral", "skipped": .success
      case "failure", "timed_out", "startup_failure", "action_required": .danger
      case "cancelled", "stale": .muted
      default: status?.lowercased() == "completed" ? .muted : .pending
      }
    }
  }

  public enum CheckTone: Sendable { case success, danger, pending, muted }

  public struct InlineComment: Equatable, Sendable, Identifiable {
    public var id: String
    public var path: String?
    public var line: Int?
    public var body: String
    public var url: String
    public var resolved: Bool

    /// `src/a.ts:12`, or nil when the host didn't say where.
    public var location: String? {
      path.map { path in line.map { "\(path):\($0)" } ?? path }
    }
  }

  public struct Comment: Equatable, Sendable, Identifiable {
    public var id: String
    public var author: Person?
    public var createdAt: Date?
    public var isReview: Bool
    /// `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED` for a review.
    public var reviewState: String?
    public var url: String?
    public var body: String
    public var blocks: [TextBlock]
    public var reactions: [Reaction]
    public var isAuthor: Bool
    public var lastEditedBy: String?
    public var inline: [InlineComment]

    /// A review with a line comment still open.
    public var isUnresolved: Bool { inline.contains { !$0.resolved } }
  }

  public struct Commit: Equatable, Sendable, Identifiable {
    public var oid: String
    public var shortOid: String
    public var subject: String
    public var author: Person?
    public var date: Date?
    public var url: String
    public var id: String { oid }
  }

  public var repo: String
  public var number: Int
  public var title: String
  public var url: String
  /// What reactions on the description are addressed by; empty from an old host.
  public var nodeId: String
  /// `OPEN` | `CLOSED` | `MERGED`.
  public var state: String
  public var isDraft: Bool
  public var merged: Bool
  public var mergeable: String
  public var headRef: String
  public var baseRef: String
  public var author: Person?
  public var createdAt: Date?
  public var body: String
  public var bodyBlocks: [TextBlock]
  public var reactions: [Reaction]
  public var lastEditedBy: String?
  public var lastEditedAt: Date?
  public var viewerLogin: String?
  /// The code host lets the viewer edit the description: its author or a maintainer.
  public var canEdit: Bool
  /// GitHub lets the viewer merge past branch protection (`viewerCanMergeAsAdmin`).
  public var canBypass: Bool = false
  public var reviewDecision: String?
  public var reviewers: [Reviewer]
  public var assignees: [Person]
  public var participants: [Person]
  public var labels: [String]
  public var linkedIssues: [LinkedIssue]
  public var stackedOn: [Link]
  public var stackedBy: [Link]
  public var checks: [Check]
  public var comments: [Comment]
  /// Oldest first.
  public var commits: [Commit]
  public var unresolvedThreads: Int
  public var headRefExists: Bool
  public var lastVisitedAt: Date?
  public var repoRoot: String?
  public var additions: Int
  public var deletions: Int

  public var isOpen: Bool { state == "OPEN" && !merged }

  /// Edit shows on the description only when the code host allows it and this device may write.
  public func offersEdit(control: Bool) -> Bool { canEdit && control }

  /// "Bypass rules and merge": a non-draft blocked only by checks or reviews, for a viewer GitHub lets merge as an admin.
  public func offersBypass(control: Bool) -> Bool {
    guard control, canBypass, !isDraft else { return false }
    switch PullRequestVerdict(self).kind {
    case .checksFailing, .checksPending, .reviewRequired, .changesRequested: return true
    default: return false
    }
  }
  public var isGitLab: Bool {
    url.contains("/-/merge_requests/") || (URL(string: url)?.host?.contains("gitlab") ?? false)
  }

  /// What to draw for the description: the host's blocks, or the raw body from a host that predates them.
  public var descriptionBlocks: [TextBlock] {
    if !bodyBlocks.isEmpty { return bodyBlocks }
    let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? [] : [TextBlock(markdown: trimmed)]
  }
}

extension PullRequestOverview.Comment {
  /// The host's blocks, or the raw body from a host that predates them.
  public var displayBlocks: [PullRequestOverview.TextBlock] {
    if !blocks.isEmpty { return blocks }
    let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? [] : [.init(markdown: trimmed)]
  }
}

/// One emoji under a comment or the description.
public struct Reaction: Equatable, Sendable, Identifiable {
  public enum Content: String, CaseIterable, Sendable {
    case thumbsUp = "THUMBS_UP"
    case thumbsDown = "THUMBS_DOWN"
    case laugh = "LAUGH"
    case hooray = "HOORAY"
    case confused = "CONFUSED"
    case heart = "HEART"
    case rocket = "ROCKET"
    case eyes = "EYES"

    public var emoji: String {
      switch self {
      case .thumbsUp: "👍"
      case .thumbsDown: "👎"
      case .laugh: "😄"
      case .hooray: "🎉"
      case .confused: "😕"
      case .heart: "❤️"
      case .rocket: "🚀"
      case .eyes: "👀"
      }
    }
  }

  public var content: Content
  public var count: Int
  public var mine: Bool
  public var id: String { content.rawValue }

  public init(content: Content, count: Int, mine: Bool) {
    self.content = content
    self.count = count
    self.mine = mine
  }

  /// Adds or takes away the viewer's one, so the row updates before the host answers.
  public static func toggled(_ reactions: [Reaction], _ content: Content) -> [Reaction] {
    var out = reactions
    if let i = out.firstIndex(where: { $0.content == content }) {
      out[i].count += out[i].mine ? -1 : 1
      out[i].mine.toggle()
      if out[i].count <= 0 { out.remove(at: i) }
    } else {
      out.append(Reaction(content: content, count: 1, mine: true))
      out.sort { a, b in
        Content.allCases.firstIndex(of: a.content)! < Content.allCases.firstIndex(of: b.content)!
      }
    }
    return out
  }
}

enum PullRequestDates {
  static func parse(_ iso: String?) -> Date? {
    guard let iso, !iso.isEmpty else { return nil }
    let fractional = ISO8601DateFormatter()
    fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return fractional.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
  }
}
