import Foundation

/// `@handle` in a message a person typed: a teammate's handle there becomes a
/// link to its page instead of a file mention. Same rule as the host's: a whole
/// handle, starting a word, with no `/` or `.` going on after it.
/// See spec/composites/teammate-mentions.md.
public enum TeammateMentions {
  /// What a link needs: the teammate's id and the name its pill shows.
  public struct Target: Equatable, Sendable {
    public var id: String
    public var name: String

    public init(id: String, name: String) {
      self.id = id
      self.name = name
    }
  }

  // swiftlint:disable:next force_try
  private static let pattern = try! NSRegularExpression(
    pattern: #"(?<![^\s(\[{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])"#)

  /// Each known `@handle` in `text`, as (range of `@handle`, teammate), in order.
  public static func matches(in text: String, teammates: [String: Target]) -> [(NSRange, Target)] {
    guard !teammates.isEmpty, text.contains("@") else { return [] }
    let ns = text as NSString
    return pattern.matches(in: text, range: NSRange(location: 0, length: ns.length)).compactMap { match in
      teammates[ns.substring(with: match.range(at: 1))].map { (match.range, $0) }
    }
  }

  /// `text` with each known `@handle` made a markdown link to its teammate, labelled with its name.
  public static func linked(_ text: String, teammates: [String: Target]) -> String {
    let found = matches(in: text, teammates: teammates)
    guard !found.isEmpty else { return text }
    let out = NSMutableString(string: text)
    for (range, target) in found.reversed() {
      let label = target.name.replacingOccurrences(of: "[", with: "").replacingOccurrences(of: "]", with: "")
      out.replaceCharacters(in: range, with: "[\(label)](\(url(for: target)))")
    }
    return out as String
  }

  public static func url(for target: Target) -> String { "argus://teammates/\(target.id)" }
}
