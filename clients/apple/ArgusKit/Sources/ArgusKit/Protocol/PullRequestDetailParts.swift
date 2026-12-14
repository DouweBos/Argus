import Foundation

/// The pieces of `RemotePullRequestDetail` the redesigned screen reads. Every field
/// is optional on the wire, so a host that predates them still decodes.

public struct RemotePullRequestTextBlock: Codable, Hashable, Sendable {
  public enum Kind: String, Codable, Sendable { case markdown, details }
  public var kind: Kind
  /// The `<summary>` of a `details` block.
  public var summary: String?
  public var markdown: String

  public init(kind: Kind, summary: String? = nil, markdown: String) {
    self.kind = kind
    self.summary = summary
    self.markdown = markdown
  }
}

public struct RemotePullRequestReaction: Codable, Hashable, Sendable {
  /// `THUMBS_UP`, `HEART`, `ROCKET`… as GitHub names them.
  public var content: String
  public var count: Int
  public var viewerHasReacted: Bool

  public init(content: String, count: Int, viewerHasReacted: Bool) {
    self.content = content
    self.count = count
    self.viewerHasReacted = viewerHasReacted
  }

  enum CodingKeys: String, CodingKey {
    case content, count
    case viewerHasReacted = "viewer_has_reacted"
  }
}

public struct RemotePullRequestPerson: Codable, Hashable, Sendable {
  public var login: String
  public var avatarUrl: String?
  /// Reviewers only: `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED`, `REQUESTED`.
  public var state: String?

  public init(login: String, avatarUrl: String? = nil, state: String? = nil) {
    self.login = login
    self.avatarUrl = avatarUrl
    self.state = state
  }

  enum CodingKeys: String, CodingKey {
    case login, state
    case avatarUrl = "avatar_url"
  }
}

public struct RemotePullRequestLink: Codable, Hashable, Sendable {
  public var number: Int
  public var title: String
  /// `OPEN` | `CLOSED` | `MERGED`.
  public var state: String
  public var isDraft: Bool
  public var url: String
  public var repo: String

  public init(number: Int, title: String, state: String, isDraft: Bool, url: String, repo: String) {
    self.number = number
    self.title = title
    self.state = state
    self.isDraft = isDraft
    self.url = url
    self.repo = repo
  }

  enum CodingKeys: String, CodingKey {
    case number, title, state, url, repo
    case isDraft = "is_draft"
  }
}

public struct RemotePullRequestLinkedIssue: Codable, Hashable, Sendable {
  /// `github` or `linear`.
  public var source: String
  public var identifier: String
  public var title: String?
  public var url: String
  /// Opens it in Argus; nil when Argus has no screen for it.
  public var argusUrl: String?

  public init(source: String, identifier: String, title: String?, url: String, argusUrl: String?) {
    self.source = source
    self.identifier = identifier
    self.title = title
    self.url = url
    self.argusUrl = argusUrl
  }

  enum CodingKeys: String, CodingKey {
    case source, identifier, title, url
    case argusUrl = "argus_url"
  }
}

public struct RemotePullRequestCommit: Codable, Hashable, Sendable {
  public var oid: String
  public var shortOid: String
  public var subject: String
  public var author: String?
  public var authorAvatarUrl: String?
  public var date: String
  public var url: String

  public init(
    oid: String, shortOid: String, subject: String, author: String?, authorAvatarUrl: String?, date: String,
    url: String
  ) {
    self.oid = oid
    self.shortOid = shortOid
    self.subject = subject
    self.author = author
    self.authorAvatarUrl = authorAvatarUrl
    self.date = date
    self.url = url
  }

  enum CodingKeys: String, CodingKey {
    case oid, subject, author, date, url
    case shortOid = "short_oid"
    case authorAvatarUrl = "author_avatar_url"
  }
}

public struct RemotePullRequestInlineComment: Codable, Hashable, Sendable {
  public var id: String
  public var path: String?
  public var line: Int?
  public var body: String
  public var url: String
  public var isResolved: Bool

  public init(id: String, path: String?, line: Int?, body: String, url: String, isResolved: Bool) {
    self.id = id
    self.path = path
    self.line = line
    self.body = body
    self.url = url
    self.isResolved = isResolved
  }

  enum CodingKeys: String, CodingKey {
    case id, path, line, body, url
    case isResolved = "is_resolved"
  }
}
