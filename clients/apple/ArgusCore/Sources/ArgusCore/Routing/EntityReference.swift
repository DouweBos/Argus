import Foundation

/// A card-kind `argus://` link in a message: what its card looks the entity up by, as client-core's
/// `EntityReference` reads it. The link's text is only the label a card falls back on.
public struct EntityReference: Hashable, Sendable, Identifiable {
  public enum Target: Hashable, Sendable {
    case agent(sessionId: String, agentId: String)
    case session(id: String)
    case proposal(id: String)
    /// `owner/repo`, or a GitLab project's group path.
    case pullRequest(repo: String, number: Int)
    case issue(identifier: String)
    case run(automationId: String, runId: String)
    /// A GitHub Actions run: `owner/repo` from `argus://actions/…`, the session from its session route.
    case ciRun(repo: String?, sessionId: String?, runId: Int)
  }

  /// Telemetry's word for each kind.
  public enum Kind: String, Sendable, CaseIterable {
    case agent, session, proposal, issue, run
    case pullRequest = "pull_request"
    case ciRun = "ci_run"
  }

  /// Most cards drawn under one message; the rest are counted.
  public static let maxCards = 6

  public let target: Target
  /// The routing doc's path, query included.
  public let path: String
  public let label: String

  public init(_ target: Target, path: String, label: String) {
    self.target = target
    self.path = path
    self.label = label
  }

  /// A reference with no link behind it, as a report block names one by id.
  public init(_ target: Target, label: String) {
    let route: ArgusRoute? =
      switch target {
      case .agent(let session, let agent): .session(id: session, agentId: agent)
      case .session(let id): .session(id: id, agentId: nil)
      case .proposal(let id): .proposal(id: id)
      case .pullRequest(let repo, let number): .pullRequest(repo: repo, number: number)
      case .issue(let identifier): .issues(issue: identifier)
      case .run(let automation, let run): automation == "quick" ? .quickRun(runId: run) : .automation(id: automation, runId: run)
      case .ciRun(_, let session?, let run): .sessionGit(id: session, view: .actions(run: run, job: nil))
      // A run by repository is a link, not a route.
      case .ciRun: nil
      }
    if case .ciRun(let repo, nil, let run) = target {
      self.init(target, path: "/actions/\(repo ?? "")/runs/\(run)", label: label)
    } else {
      self.init(target, path: route?.path ?? "/", label: label)
    }
  }

  /// The ids a card-kind link names; nil for any other link.
  public init?(link: EntityLink, label: String = "") {
    if link.kind == .ciRun, let named = EntityLink.actionsRun(link.path) {
      self.init(.ciRun(repo: named.repo, sessionId: nil, runId: named.runId), path: link.path, label: label)
      return
    }
    guard let route = ArgusRoute(path: link.path) else { return nil }
    let target: Target
    switch (link.kind, route) {
    case (.agent, .session(let session, let agent?)): target = .agent(sessionId: session, agentId: agent)
    case (.session, .session(let id, _)), (.session, .sessionGit(let id, _)), (.session, .sessionCode(let id, _, _)):
      target = .session(id: id)
    case (.proposal, .proposal(let id)): target = .proposal(id: id)
    case (.pullRequest, .pullRequest(let repo, let number, _, _, _)), (.pullRequest, .pullRequestGuide(let repo, let number)):
      guard number > 0, repo.split(separator: "/").count >= 2 else { return nil }
      target = .pullRequest(repo: repo, number: number)
    case (.issue, .issues(_, let issue?, _)):
      guard issue.wholeMatch(of: /[A-Za-z][A-Za-z0-9]*-\d+/) != nil else { return nil }
      target = .issue(identifier: issue.uppercased())
    case (.run, .automation(let automation, let run?)): target = .run(automationId: automation, runId: run)
    case (.run, .quickRun(let run?)): target = .run(automationId: "quick", runId: run)
    case (.ciRun, .sessionGit(let session, .actions(let run?, _))):
      target = .ciRun(repo: nil, sessionId: session, runId: run)
    default: return nil
    }
    self.init(target, path: link.path, label: label)
  }

  public var kind: Kind {
    switch target {
    case .agent: .agent
    case .session: .session
    case .proposal: .proposal
    case .pullRequest: .pullRequest
    case .issue: .issue
    case .run: .run
    case .ciRun: .ciRun
    }
  }

  /// Its identity: two links to the same thing make one card.
  public var key: String {
    switch target {
    case .agent(_, let agent): "agent:\(agent)"
    case .session(let id): "session:\(id)"
    case .proposal(let id): "proposal:\(id)"
    case .pullRequest(let repo, let number): "pullRequest:\(repo.lowercased())#\(number)"
    case .issue(let identifier): "issue:\(identifier)"
    case .run(_, let run): "run:\(run)"
    // A run's identity is its id, not the attempt nor the way it was linked.
    case .ciRun(_, _, let run): "ciRun:\(run)"
    }
  }

  public var id: String { key }

  /// A pull request's reference opening on one of its tabs (`?tab=`); any other reference as it is.
  public func opening(_ tab: PullRequestTab) -> EntityReference {
    guard case .pullRequest(let repo, let number) = target else { return self }
    return EntityReference(target, path: ArgusRoute.pullRequest(repo: repo, number: number, tab: tab).path, label: label)
  }

  /// What its pill opens; the card opens the same.
  public var link: EntityLink {
    let linkKind: EntityLink.Kind =
      switch kind {
      case .agent: .agent
      case .session: .session
      case .proposal: .proposal
      case .pullRequest: .pullRequest
      case .issue: .issue
      case .run: .run
      case .ciRun: .ciRun
      }
    return EntityLink(path: path, kind: linkKind)
  }
}

extension EntityLink {
  // Code is blanked rather than parsed: a link inside it is text, not a reference.
  private static let code = try! NSRegularExpression(
    pattern: #"(^|\n)(```|~~~)[\s\S]*?(?:\n\2[^\n]*(?=\n|$)|$)|(`+)[^`]*?\3"#)
  private static let markdownLink = try! NSRegularExpression(
    pattern: #"(?<!!)\[([^\]\n]*)\]\((argus://[^)\s]+)\)"#, options: [.caseInsensitive])

  /// The card-kind `argus://` links in a message, each once, in the order they first appear.
  /// Links inside code don't count; `excluding` drops the one whose screen this message is already on.
  public static func extract(
    from markdown: String, excluding: (EntityReference) -> Bool = { _ in false }
  ) -> [EntityReference] {
    guard markdown.contains("argus://") else { return [] }
    let source = markdown as NSString
    let text = NSMutableString(string: markdown)
    for match in code.matches(in: markdown, range: NSRange(location: 0, length: source.length)).reversed() {
      let lead = match.range(at: 1).location == NSNotFound ? "" : source.substring(with: match.range(at: 1))
      text.replaceCharacters(in: match.range, with: lead + " ")
    }
    let blanked = text as String
    var seen: Set<String> = []
    var out: [EntityReference] = []
    for match in markdownLink.matches(in: blanked, range: NSRange(location: 0, length: text.length)) {
      let label = text.substring(with: match.range(at: 1))
      guard let link = EntityLink(string: text.substring(with: match.range(at: 2))),
        let reference = EntityReference(link: link, label: label), !excluding(reference),
        seen.insert(reference.key).inserted
      else { continue }
      out.append(reference)
    }
    return out
  }
}
