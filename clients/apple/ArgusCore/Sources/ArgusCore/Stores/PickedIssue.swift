import ArgusKit
import Foundation

/// An issue picked to start an agent from: a Linear one, or one in the
/// project's GitHub repository.
public enum PickedIssue: Identifiable, Hashable, Sendable {
  public static func == (a: Self, b: Self) -> Bool { a.id == b.id }
  public func hash(into hasher: inout Hasher) { hasher.combine(id) }

  case linear(ArgusProtocol.LinearIssue)
  case github(ArgusProtocol.GithubIssue)

  public var id: String {
    switch self {
    case .linear(let issue): "linear:\(issue.id)"
    case .github(let issue): "github:\(issue.url)"
    }
  }

  /// `ENG-123` or `#42`.
  public var identifier: String {
    switch self {
    case .linear(let issue): issue.identifier
    case .github(let issue): "#\(issue.number)"
    }
  }

  public var title: String {
    switch self {
    case .linear(let issue): issue.title
    case .github(let issue): issue.title
    }
  }

  /// The identifier, then the Linear status or the GitHub labels.
  public var subtitle: String {
    switch self {
    case .linear(let issue): "\(issue.identifier) · \(issue.state.name)"
    case .github(let issue): ([identifier] + issue.labels.prefix(3)).joined(separator: " · ")
    }
  }
}

/// Where the issue picker looks.
public enum IssueSource: String, CaseIterable, Identifiable, Sendable {
  case linear, github
  public var id: String { rawValue }
  public var label: String { self == .linear ? "Linear" : "GitHub" }
}
