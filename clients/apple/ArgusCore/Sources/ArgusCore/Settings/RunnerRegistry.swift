import ArgusKit
import Foundation

public enum RunnerRegistryAction: String, Sendable {
  case add, update, remove

  public var title: String {
    switch self {
    case .add: "Add"
    case .update: "Update"
    case .remove: "Remove"
    }
  }
}

/// How a registry row reads, shared by the Mac and the phone.
extension ArgusProtocol.RunnerRegistryAgent: Identifiable {
  /// What the row's trailing control does.
  public enum Control: Equatable, Sendable {
    case installing
    case action(RunnerRegistryAction)
    /// The last add or update failed; trying again repeats it.
    case retry(RunnerRegistryAction)
    /// Nothing in the registry runs on this computer.
    case unavailable
  }

  public var isAdded: Bool { installed != nil }

  public var control: Control {
    if status == .installing { return .installing }
    if status == .failed { return .retry(isAdded ? .update : .add) }
    if isAdded { return .action(updateAvailable ? .update : .remove) }
    return distribution == nil ? .unavailable : .action(.add)
  }

  /// "1.2.0", or "1.2.0 → 1.3.0" when the registry has a newer one.
  public var versionLabel: String {
    guard let installed else { return version }
    return updateAvailable ? "\(installed.version) → \(version)" : installed.version
  }

  /// "npx", "uvx" or "Binary".
  public var distributionLabel: String? {
    switch (installed?.distribution ?? distribution)?.rawValue {
    case "npx": "npx"
    case "uvx": "uvx"
    case "binary": "Binary"
    default: nil
    }
  }

  /// License and how it runs, as the row's meta line.
  public var metaLabel: String {
    [license, distributionLabel].compactMap { $0 }.joined(separator: " · ")
  }

  public var repositoryURL: URL? { (repository ?? website).flatMap(URL.init(string:)) }
}

/// The registry page: added agents first, then the rest, both by name; agents
/// a built-in runner already covers are left out and only counted.
public struct RunnerRegistrySections: Sendable {
  public let added: [ArgusProtocol.RunnerRegistryAgent]
  public let available: [ArgusProtocol.RunnerRegistryAgent]
  public let builtInCount: Int

  public init(_ agents: [ArgusProtocol.RunnerRegistryAgent], query: String = "") {
    let offered = agents.filter { $0.builtInRunnerId == nil }
    builtInCount = agents.count - offered.count
    let needle = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let matching =
      needle.isEmpty
      ? offered
      : offered.filter {
        $0.name.lowercased().contains(needle) || $0.id.contains(needle)
          || $0.description.lowercased().contains(needle)
      }
    let sorted = matching.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    added = sorted.filter(\.isAdded)
    available = sorted.filter { !$0.isAdded }
  }

  public var isEmpty: Bool { added.isEmpty && available.isEmpty }

  /// Poll while a download runs on the computer.
  public static func isInstalling(_ listing: ArgusProtocol.RunnerRegistryListing?) -> Bool {
    listing?.agents.contains { $0.status == .installing } ?? false
  }
}
