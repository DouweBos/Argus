import ArgusKit
import Foundation

/// The words a custom widget's row and Home Screen placeholder use.
public enum CustomWidgetText {
  /// A row's second line after its source: when it last refreshed, or why not.
  public struct Caption: Equatable, Sendable {
    public let text: String
    /// The last refresh failed; drawn in the warning tone.
    public let warning: Bool
  }

  public static func caption(
    _ widget: ArgusProtocol.CustomWidget, refreshing: Bool = false, now: Date = Date()
  ) -> Caption {
    if refreshing || widget.status == .refreshing { return Caption(text: "Refreshing", warning: false) }
    switch widget.status {
    case .needsApproval:
      return Caption(text: "Waiting for approval in the chat", warning: true)
    case .failed:
      let when = widget.refreshedAt.map { " · \(ago($0, now: now))" } ?? ""
      return Caption(text: "Couldn't refresh\(when)", warning: true)
    default:
      guard let refreshedAt = widget.refreshedAt else { return Caption(text: "Not refreshed yet", warning: false) }
      return Caption(text: "Updated \(ago(refreshedAt, now: now))", warning: false)
    }
  }

  /// "just now", "5m ago", "2h ago", "3d ago" from epoch ms.
  public static func ago(_ ms: Double, now: Date = Date()) -> String {
    let minutes = max(Int((now.timeIntervalSince1970 * 1000 - ms) / 60_000), 0)
    if minutes < 1 { return "just now" }
    if minutes < 60 { return "\(minutes)m ago" }
    let hours = minutes / 60
    return hours < 24 ? "\(hours)h ago" : "\(hours / 24)d ago"
  }

  /// The one-line Home Screen instruction under a change card's preview on the phones.
  public static let addToHomeScreen =
    "Add it: long-press the Home Screen › Edit › Add Widget › Argus › Argus Custom, then tap it to pick this widget."
}
