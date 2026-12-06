import ArgusKit
import Foundation

/// How a device on the account is named and drawn, the same on the Mac and the phone.
public enum AccountMemberText {
  public static func icon(_ member: AccountMember?) -> String {
    switch member?.kind {
    case "ios": "iphone"
    case "android": "smartphone"
    case "mac": "laptopcomputer"
    case "web": "globe"
    default: Icon.desktop
    }
  }

  /// "Proteus runner on Douwe's MacBook": which app, on which device.
  public static func title(name: String, app: String) -> String { "\(app) on \(name)" }

  public static func title(_ member: AccountMember?, fallback: String = "A device") -> String {
    member?.title ?? fallback
  }

  /// The app beside a member's name, left off for Argus, which nearly every member is.
  public static func appBadge(_ member: AccountMember?) -> String? {
    guard let member, member.appId != AccountApps.defaultApp else { return nil }
    return member.appLabel
  }

  public static func kind(_ member: AccountMember?) -> String {
    guard let member else { return "" }
    if member.role == .host {
      switch member.platform {
      case "darwin": return "Mac computer"
      case "linux": return "Linux computer"
      case "win32": return "Windows computer"
      // A platform added after this build: still a trusted host, just unnamed.
      default: return "Computer"
      }
    }
    switch member.kind {
    case "ios": return "iPhone"
    case "android": return "Android phone"
    case "mac": return "Mac app"
    case "electron": return "Desktop app"
    case "web": return "Browser"
    // A kind added after this build: still a trusted device, just unnamed.
    default: return "Device"
    }
  }

  /// Kind, date, and the code it was approved with, so a device approved
  /// while it was away can check it.
  public static func detail(_ member: AccountMember, code: String?) -> String {
    let base = "\(kind(member)) · added \(added(member))"
    return code.map { "\(base) · code \(groupedCode($0))" } ?? base
  }

  public static func added(_ member: AccountMember) -> String {
    Date(timeIntervalSince1970: member.createdAt / 1000).formatted(date: .abbreviated, time: .omitted)
  }

  /// A six-digit approval code read as two halves, the way both screens show it.
  public static func groupedCode(_ code: String) -> String {
    code.count == 6 ? "\(code.prefix(3)) \(code.suffix(3))" : code
  }
}

/// "Online", or "Offline · last seen 2 h ago".
public enum AccountPresenceText {
  public static let unfinished = "Didn't finish linking — remove it or link again"

  public static func text(online: Bool, lastSeen: Double?, unfinished: Bool = false, now: Date = Date()) -> String {
    if unfinished { return Self.unfinished }
    if online { return "Online" }
    guard let lastSeen else { return "Offline" }
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .abbreviated
    let seen = Date(timeIntervalSince1970: lastSeen / 1000)
    return "Offline · last seen \(formatter.localizedString(for: seen, relativeTo: now))"
  }
}
