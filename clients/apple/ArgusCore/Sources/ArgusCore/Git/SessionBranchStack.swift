import ArgusKit
import Foundation

/// The branch stack a session's checkout belongs to, bottom layer first, each followed by the ones built on it.
public struct SessionBranchStack: Decodable, Hashable, Sendable {
  public let trunk: String
  public let layers: [Layer]

  public struct Layer: Decodable, Hashable, Sendable, Identifiable {
    public enum Health: String, Decodable, Hashable, Sendable {
      case needsRestack = "needs_restack"
      case parentMerged = "parent_merged"
    }

    public let branch: String
    public let tip: String
    public let base: String
    public let parent: String?
    public let commitCount: Int
    public let pullRequest: RemoteSessionPullRequest?
    public let health: [Health]
    public let isCurrent: Bool
    /// 0 for the bottom layer; siblings of a fork share one.
    public let depth: Int

    public var id: String { branch }

    enum CodingKeys: String, CodingKey {
      case branch, tip, base, parent, health, depth
      case commitCount = "commit_count"
      case pullRequest = "pull_request"
      case isCurrent = "is_current"
    }

    public init(
      branch: String, tip: String = "", base: String = "", parent: String?, commitCount: Int,
      pullRequest: RemoteSessionPullRequest? = nil, health: [Health] = [], isCurrent: Bool = false, depth: Int
    ) {
      self.branch = branch
      self.tip = tip
      self.base = base
      self.parent = parent
      self.commitCount = commitCount
      self.pullRequest = pullRequest
      self.health = health
      self.isCurrent = isCurrent
      self.depth = depth
    }

    /// Unknown health values from newer hosts are dropped rather than failing the stack.
    public init(from decoder: Decoder) throws {
      let c = try decoder.container(keyedBy: CodingKeys.self)
      branch = try c.decode(String.self, forKey: .branch)
      tip = try c.decode(String.self, forKey: .tip)
      base = try c.decode(String.self, forKey: .base)
      parent = try c.decodeIfPresent(String.self, forKey: .parent)
      commitCount = try c.decode(Int.self, forKey: .commitCount)
      pullRequest = try? c.decodeIfPresent(RemoteSessionPullRequest.self, forKey: .pullRequest)
      health = (try c.decodeIfPresent([String].self, forKey: .health) ?? []).compactMap(Health.init(rawValue:))
      isCurrent = try c.decode(Bool.self, forKey: .isCurrent)
      depth = try c.decode(Int.self, forKey: .depth)
    }

    /// What the layer needs, as one short phrase; nil when it's fine.
    public var healthNote: String? {
      if health.contains(.parentMerged) { return "Parent merged" }
      if health.contains(.needsRestack) { return "Needs restack" }
      return nil
    }
  }

  public init(trunk: String, layers: [Layer]) {
    self.trunk = trunk
    self.layers = layers
  }

  public var current: Layer? { layers.first(where: \.isCurrent) }

  public func layer(_ branch: String) -> Layer? { layers.first { $0.branch == branch } }

  /// The branch prefix the current layer shares with the one next to it (`douwe/engage-273-`), said once
  /// above the list instead of on every row.
  public var sharedPrefix: String? {
    guard let current,
      let neighbour = layers.first(where: { $0.branch == current.parent })
        ?? layers.first(where: { $0.parent == current.branch })
    else { return nil }
    let common = Array(zip(current.branch, neighbour.branch).prefix { $0 == $1 }.map(\.0))
    guard let cut = common.lastIndex(where: { $0 == "/" || $0 == "-" }), cut >= 2 else { return nil }
    return String(common[...cut])
  }

  /// The layer's branch without `sharedPrefix`.
  public func shortName(_ layer: Layer) -> String {
    guard let prefix = sharedPrefix, layer.branch.hasPrefix(prefix), layer.branch.count > prefix.count else {
      return layer.branch
    }
    return String(layer.branch.dropFirst(prefix.count))
  }
}
