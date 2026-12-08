import ArgusKit
import Observation

/// The badge colours users picked, by repo root, from every attached computer. Each
/// `HostStore` publishes its own projects' here, so one lookup serves every badge.
@MainActor
@Observable
public final class ProjectColors {
  public static let shared = ProjectColors()

  private var byOwner: [ObjectIdentifier: [String: ArgusProtocol.ProjectColor]] = [:]

  public init() {}

  /// The picked colour for `repoRoot`, nil when its path's hash picks one.
  public func color(for repoRoot: String) -> ArgusProtocol.ProjectColor? {
    for colors in byOwner.values {
      if let color = colors[repoRoot] { return color }
    }
    return nil
  }

  /// Replaces what `owner` published before.
  public func publish(_ projects: [RemoteProject], from owner: AnyObject) {
    var colors: [String: ArgusProtocol.ProjectColor] = [:]
    for project in projects { if let color = project.color { colors[project.repoRoot] = color } }
    let key = ObjectIdentifier(owner)
    guard byOwner[key] ?? [:] != colors else { return }
    byOwner[key] = colors.isEmpty ? nil : colors
  }
}
