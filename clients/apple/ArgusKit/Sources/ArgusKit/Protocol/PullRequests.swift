import Foundation

/// Pull requests, as the computer's `gh` reports them. Ported from
/// `packages/remote-protocol/src/models.ts`.
///
/// Narrowed for a phone: the body, whether CI is happy, and the conversation.
/// The file-by-file review stays on the desktop.

public struct RemotePullRequest: Codable, Hashable, Sendable, Identifiable {
  public var number: Int
  public var title: String
  /// `owner/repo`, which is also how the write methods address it.
  public var repo: String
  /// The project this PR's repo maps to.
  public var repoRoot: String
  public var author: String?
  public var isDraft: Bool
  /// `APPROVED` | `CHANGES_REQUESTED` | `REVIEW_REQUIRED` | nil.
  public var reviewDecision: String?
  public var headRef: String
  public var baseRef: String
  public var url: String
  public var updatedAt: String
  /// Why it's in your list: assigned, review requested, authored by you…
  public var reasons: [String]

  public var id: String { "\(repo)#\(number)" }

  enum CodingKeys: String, CodingKey {
    case number, title, repo, author, url, reasons
    case repoRoot = "repo_root"
    case isDraft = "is_draft"
    case reviewDecision = "review_decision"
    case headRef = "head_ref"
    case baseRef = "base_ref"
    case updatedAt = "updated_at"
  }
}

public struct RemotePullRequestCheck: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var status: String?
  public var conclusion: String?
  /// Branch protection requires it before merging.
  public var required: Bool?
  public var detailsUrl: String?

  public var id: String { name }

  /// Green, red, or still going.
  public var tone: Tone {
    switch conclusion?.lowercased() {
    case "success", "neutral", "skipped": .success
    case "failure", "timed_out", "startup_failure", "action_required": .danger
    case "cancelled", "stale": .muted
    default: status?.lowercased() == "completed" ? .muted : .warning
    }
  }

  public enum Tone: Sendable { case success, danger, warning, muted }

  enum CodingKeys: String, CodingKey {
    case name, status, conclusion, required
    case detailsUrl = "details_url"
  }
}

public struct RemotePullRequestComment: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var author: String?
  public var body: String
  public var createdAt: String
  public var kind: Kind
  /// Review verdict for a `review` entry.
  public var reviewState: String?
  public var authorAvatarUrl: String?
  public var url: String?
  public var bodyBlocks: [RemotePullRequestTextBlock]?
  public var reactions: [RemotePullRequestReaction]?
  /// The commenter opened the pull request.
  public var isAuthor: Bool?
  public var lastEditedBy: String?
  public var inlineComments: [RemotePullRequestInlineComment]?

  public enum Kind: String, Codable, Sendable { case issue, review }

  enum CodingKeys: String, CodingKey {
    case id, author, body, kind, url, reactions
    case createdAt = "created_at"
    case reviewState = "review_state"
    case authorAvatarUrl = "author_avatar_url"
    case bodyBlocks = "body_blocks"
    case isAuthor = "is_author"
    case lastEditedBy = "last_edited_by"
    case inlineComments = "inline_comments"
  }
}

public struct RemotePullRequestDetail: Codable, Hashable, Sendable, Identifiable {
  public var number: Int
  public var title: String
  public var repo: String
  public var url: String
  public var author: String?
  public var body: String
  public var state: String
  public var isDraft: Bool
  public var merged: Bool
  /// GitHub's own word: `MERGEABLE`, `CONFLICTING`, `UNKNOWN`.
  public var mergeable: String
  public var headRef: String
  public var baseRef: String
  /// The head commit a review guide is keyed by; nil from a host that predates guides.
  public var headSha: String?
  public var additions: Int
  public var deletions: Int
  public var changedFiles: Int
  public var checks: [RemotePullRequestCheck]
  public var comments: [RemotePullRequestComment]
  /// What reactions on the description are addressed by.
  public var nodeId: String?
  public var authorAvatarUrl: String?
  public var createdAt: String?
  public var bodyBlocks: [RemotePullRequestTextBlock]?
  public var reactions: [RemotePullRequestReaction]?
  public var lastEditedBy: String?
  public var lastEditedAt: String?
  public var viewerLogin: String?
  /// The viewer may edit the description; nil from a host that predates editing.
  public var viewerCanEdit: Bool?
  /// The viewer may merge past branch protection (GitHub's admin merge); nil from an older host.
  public var viewerCanBypass: Bool?
  /// `APPROVED` | `CHANGES_REQUESTED` | `REVIEW_REQUIRED` | nil.
  public var reviewDecision: String?
  public var reviewers: [RemotePullRequestPerson]?
  public var assignees: [RemotePullRequestPerson]?
  public var participants: [RemotePullRequestPerson]?
  public var labels: [String]?
  public var linkedIssues: [RemotePullRequestLinkedIssue]?
  public var stackedOn: [RemotePullRequestLink]?
  public var stackedBy: [RemotePullRequestLink]?
  /// Oldest first.
  public var commits: [RemotePullRequestCommit]?
  public var unresolvedThreads: Int?
  public var headRefExists: Bool?
  /// When the host last showed it, before this look.
  public var lastVisitedAt: String?
  /// The project holding the repo; resolving conflicts in a session needs one.
  public var repoRoot: String?

  public var id: String { "\(repo)#\(number)" }

  /// Nothing red, and nothing still running.
  public var checksPassing: Bool {
    !checks.isEmpty && checks.allSatisfy { $0.tone == .success || $0.tone == .muted }
  }

  enum CodingKeys: String, CodingKey {
    case number, title, repo, url, author, body, state, merged, mergeable, checks, comments
    case isDraft = "is_draft"
    case headRef = "head_ref"
    case baseRef = "base_ref"
    case headSha = "head_sha"
    case additions, deletions
    case changedFiles = "changed_files"
    case nodeId = "node_id"
    case authorAvatarUrl = "author_avatar_url"
    case createdAt = "created_at"
    case bodyBlocks = "body_blocks"
    case reactions
    case lastEditedBy = "last_edited_by"
    case lastEditedAt = "last_edited_at"
    case viewerLogin = "viewer_login"
    case viewerCanEdit = "viewer_can_edit"
    case viewerCanBypass = "viewer_can_bypass"
    case reviewDecision = "review_decision"
    case reviewers, assignees, participants, labels, commits
    case linkedIssues = "linked_issues"
    case stackedOn = "stacked_on"
    case stackedBy = "stacked_by"
    case unresolvedThreads = "unresolved_threads"
    case headRefExists = "head_ref_exists"
    case lastVisitedAt = "last_visited_at"
    case repoRoot = "repo_root"
  }
}

public enum RemoteMergeStrategy: String, Codable, Sendable, CaseIterable {
  case squash, merge, rebase

  /// The last one used, remembered by every app that merges.
  public static let preferenceKey = "pullRequestMergeStrategy"

  public var label: String {
    switch self {
    case .squash: "Squash and merge"
    case .merge: "Create a merge commit"
    case .rebase: "Rebase and merge"
    }
  }
}
