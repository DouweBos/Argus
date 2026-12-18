import ArgusKit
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

  /// One `@handle` in a message: the teammate it names now, or nil when that teammate is gone.
  public struct Mention: Equatable, Sendable {
    public var range: NSRange
    public var handle: String
    public var target: Target?
  }

  // swiftlint:disable:next force_try
  private static let pattern = try! NSRegularExpression(
    pattern: #"(?<![^\s(\[{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])"#)

  // An inline code span, `` `…` `` on one line.
  // swiftlint:disable:next force_try
  private static let codeSpan = try! NSRegularExpression(pattern: "`[^`\\n]*`")

  /// The teammate `@handle`s in `text`, in order. A message that recorded whom it named
  /// (`recorded`) keeps naming them by id, under their current name, or as gone once deleted;
  /// one that recorded nothing (sent before Argus kept it) goes by today's handles.
  public static func mentions(
    in text: String, recorded: [RemoteMessageMention]? = nil, teammates: [String: Target]
  ) -> [Mention] {
    guard text.contains("@"), recorded?.isEmpty == false || (recorded == nil && !teammates.isEmpty) else { return [] }
    let byId = Dictionary(teammates.values.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    let ns = text as NSString
    return pattern.matches(in: text, range: NSRange(location: 0, length: ns.length)).compactMap { match in
      let handle = ns.substring(with: match.range(at: 1))
      if let recorded {
        guard let named = recorded.first(where: { $0.handle == handle }) else { return nil }
        return Mention(range: match.range, handle: handle, target: byId[named.teammateId])
      }
      return teammates[handle].map { Mention(range: match.range, handle: handle, target: $0) }
    }
  }

  /// Each known `@handle` in `text`, as (range of `@handle`, teammate), in order.
  public static func matches(in text: String, teammates: [String: Target]) -> [(NSRange, Target)] {
    mentions(in: text, teammates: teammates).compactMap { m in m.target.map { (m.range, $0) } }
  }

  /// `text` with each named teammate's `@handle` made a markdown link to it, labelled with its
  /// name. A gone teammate's handle stays as typed; `gone` lists those, for the caller to keep
  /// them plain rather than file links.
  public static func linked(
    _ text: String, recorded: [RemoteMessageMention]? = nil, teammates: [String: Target]
  ) -> (text: String, gone: Set<String>) {
    // Markdown shows a link's source inside an inline code span, so a handle there stays as typed.
    let code = codeSpan.matches(in: text, range: NSRange(location: 0, length: (text as NSString).length)).map(\.range)
    let found = mentions(in: text, recorded: recorded, teammates: teammates).filter { mention in
      !code.contains { NSIntersectionRange($0, mention.range).length > 0 }
    }
    guard !found.isEmpty else { return (text, []) }
    let out = NSMutableString(string: text)
    var gone: Set<String> = []
    for mention in found.reversed() {
      guard let target = mention.target else {
        gone.insert(mention.handle)
        continue
      }
      let label = target.name.replacingOccurrences(of: "[", with: "").replacingOccurrences(of: "]", with: "")
      out.replaceCharacters(in: mention.range, with: "[\(label)](\(url(for: target)))")
    }
    return (out as String, gone)
  }

  /// `text` with each known `@handle` made a markdown link to its teammate, labelled with its name.
  public static func linked(_ text: String, teammates: [String: Target]) -> String {
    linked(text, recorded: nil, teammates: teammates).text
  }

  public static func url(for target: Target) -> String { "argus://teammates/\(target.id)" }
}
