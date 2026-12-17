import ArgusKit
import Foundation

extension PullRequestOverview {
  /// The Mac's `get_pull_request_detail`.
  public init(_ d: ArgusProtocol.PullRequestDetail) {
    let person = { (login: String?, avatar: String?) -> Person? in
      login.map { Person(login: $0, avatarURL: avatar.flatMap(URL.init(string:))) }
    }
    self.init(
      repo: d.repoNameWithOwner, number: Int(d.number), title: d.title, url: d.url, nodeId: d.nodeId,
      state: d.state, isDraft: d.isDraft, merged: d.merged, mergeable: d.mergeable, headRef: d.headRefName,
      baseRef: d.baseRefName, author: person(d.author, d.authorAvatarUrl),
      createdAt: PullRequestDates.parse(d.createdAt), body: d.body,
      bodyBlocks: d.bodyBlocks.map(Self.block), reactions: d.reactions.compactMap(Self.reaction),
      lastEditedBy: d.lastEditedBy, lastEditedAt: PullRequestDates.parse(d.lastEditedAt),
      viewerLogin: d.viewerLogin, canEdit: d.viewerCanEdit ?? false, canBypass: d.viewerCanBypass ?? false,
      reviewDecision: d.reviewDecision,
      reviewers: d.reviewers.map {
        Reviewer(
          person: Person(login: $0.login, avatarURL: $0.avatarUrl.flatMap(URL.init(string:))),
          state: ReviewerState(rawValue: $0.state.rawValue) ?? .commented)
      },
      assignees: d.assignees.compactMap { person($0.login, $0.avatarUrl) },
      participants: d.participants.compactMap { person($0.login, $0.avatarUrl) },
      labels: d.labels,
      linkedIssues: d.linkedIssues.map {
        LinkedIssue(
          isLinear: $0.source.rawValue == "linear", identifier: $0.identifier, title: $0.title, url: $0.url,
          argusURL: $0.argusUrl)
      },
      stackedOn: d.stackedOn.map(Self.link), stackedBy: d.stackedBy.map(Self.link),
      checks: d.checks.map {
        Check(name: $0.name, status: $0.status?.rawValue, conclusion: $0.conclusion?.rawValue, required: $0.isRequired)
      },
      comments: d.comments.map { c in
        Comment(
          id: c.id, author: person(c.author, c.authorAvatarUrl), createdAt: PullRequestDates.parse(c.createdAt),
          isReview: c.kind.rawValue == "review", reviewState: c.reviewState, url: c.url, body: c.body,
          blocks: c.bodyBlocks.map(Self.block), reactions: c.reactions.compactMap(Self.reaction),
          isAuthor: c.isAuthor, lastEditedBy: c.lastEditedBy,
          inline: (c.inlineComments ?? []).map {
            InlineComment(
              id: $0.id, path: $0.path, line: $0.line.map { Int($0) }, body: $0.body, url: $0.url,
              resolved: $0.isResolved)
          })
      },
      commits: d.commitList
        .map {
          Commit(
            oid: $0.oid, shortOid: $0.abbreviatedOid,
            subject: $0.message.components(separatedBy: "\n").first ?? "",
            author: person($0.author, $0.authorAvatarUrl), date: PullRequestDates.parse($0.committedDate),
            url: $0.url)
        }
        .sorted { ($0.date ?? .distantPast) < ($1.date ?? .distantPast) },
      unresolvedThreads: Int(d.unresolvedThreads), headRefExists: d.headRefExists,
      lastVisitedAt: PullRequestDates.parse(d.lastVisitedAt), repoRoot: d.repoRoot,
      additions: Int(d.additions), deletions: Int(d.deletions))
  }

  /// The phone's `github.pull_request`; fields a host omits read as empty.
  public init(_ d: RemotePullRequestDetail) {
    let person = { (login: String?, avatar: String?) -> Person? in
      login.map { Person(login: $0, avatarURL: avatar.flatMap(URL.init(string:))) }
    }
    self.init(
      repo: d.repo, number: d.number, title: d.title, url: d.url, nodeId: d.nodeId ?? "", state: d.state,
      isDraft: d.isDraft, merged: d.merged, mergeable: d.mergeable, headRef: d.headRef, baseRef: d.baseRef,
      author: person(d.author, d.authorAvatarUrl), createdAt: PullRequestDates.parse(d.createdAt), body: d.body,
      bodyBlocks: (d.bodyBlocks ?? []).map(Self.block), reactions: (d.reactions ?? []).compactMap(Self.reaction),
      lastEditedBy: d.lastEditedBy, lastEditedAt: PullRequestDates.parse(d.lastEditedAt),
      viewerLogin: d.viewerLogin, canEdit: d.viewerCanEdit ?? false, canBypass: d.viewerCanBypass ?? false,
      reviewDecision: d.reviewDecision,
      reviewers: (d.reviewers ?? []).map {
        Reviewer(
          person: Person(login: $0.login, avatarURL: $0.avatarUrl.flatMap(URL.init(string:))),
          state: ReviewerState(rawValue: $0.state ?? "") ?? .commented)
      },
      assignees: (d.assignees ?? []).compactMap { person($0.login, $0.avatarUrl) },
      participants: (d.participants ?? []).compactMap { person($0.login, $0.avatarUrl) },
      labels: d.labels ?? [],
      linkedIssues: (d.linkedIssues ?? []).map {
        LinkedIssue(
          isLinear: $0.source == "linear", identifier: $0.identifier, title: $0.title, url: $0.url,
          argusURL: $0.argusUrl)
      },
      stackedOn: (d.stackedOn ?? []).map(Self.link), stackedBy: (d.stackedBy ?? []).map(Self.link),
      checks: d.checks.map {
        Check(name: $0.name, status: $0.status, conclusion: $0.conclusion, required: $0.required ?? false)
      },
      comments: d.comments.map { c in
        Comment(
          id: c.id, author: person(c.author, c.authorAvatarUrl), createdAt: PullRequestDates.parse(c.createdAt),
          isReview: c.kind == .review, reviewState: c.reviewState, url: c.url, body: c.body,
          blocks: (c.bodyBlocks ?? []).map(Self.block), reactions: (c.reactions ?? []).compactMap(Self.reaction),
          isAuthor: c.isAuthor ?? false, lastEditedBy: c.lastEditedBy,
          inline: (c.inlineComments ?? []).map {
            InlineComment(
              id: $0.id, path: $0.path, line: $0.line, body: $0.body, url: $0.url, resolved: $0.isResolved)
          })
      },
      commits: (d.commits ?? []).map {
        Commit(
          oid: $0.oid, shortOid: $0.shortOid, subject: $0.subject, author: person($0.author, $0.authorAvatarUrl),
          date: PullRequestDates.parse($0.date), url: $0.url)
      },
      unresolvedThreads: d.unresolvedThreads ?? 0, headRefExists: d.headRefExists ?? true,
      lastVisitedAt: PullRequestDates.parse(d.lastVisitedAt), repoRoot: d.repoRoot,
      additions: d.additions, deletions: d.deletions)
  }

  private static func block(_ b: ArgusProtocol.PullRequestTextBlock) -> TextBlock {
    TextBlock(isDetails: b.kind.rawValue == "details", summary: b.summary, markdown: b.markdown)
  }

  private static func block(_ b: RemotePullRequestTextBlock) -> TextBlock {
    TextBlock(isDetails: b.kind == .details, summary: b.summary, markdown: b.markdown)
  }

  private static func reaction(_ r: ArgusProtocol.PullRequestReaction) -> Reaction? {
    Reaction.Content(rawValue: r.content.rawValue).map {
      Reaction(content: $0, count: Int(r.count), mine: r.viewerHasReacted)
    }
  }

  private static func reaction(_ r: RemotePullRequestReaction) -> Reaction? {
    Reaction.Content(rawValue: r.content).map { Reaction(content: $0, count: r.count, mine: r.viewerHasReacted) }
  }

  private static func link(_ l: ArgusProtocol.PullRequestLink) -> Link {
    Link(number: Int(l.number), title: l.title, state: l.state, isDraft: l.isDraft, url: l.url, repo: l.repo)
  }

  private static func link(_ l: RemotePullRequestLink) -> Link {
    Link(number: l.number, title: l.title, state: l.state, isDraft: l.isDraft, url: l.url, repo: l.repo)
  }
}
