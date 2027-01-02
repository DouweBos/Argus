import Foundation

/// `![alt](src)` standing alone on a line: screenshots and badges in a README,
/// or an image an agent shows in its own message.
public enum MarkdownImageLine {
  public struct Image: Equatable, Hashable, Sendable {
    public let alt: String
    public let source: String

    public init(alt: String, source: String) {
      self.alt = alt
      self.source = source
    }
  }

  /// The images when the text is nothing but images separated by whitespace; nil otherwise.
  /// A `<…>` target may hold spaces; a `"title"` is dropped.
  public static func images(in text: String) -> [Image]? {
    var images: [Image] = []
    var rest = Substring(text)
    while let match = rest.firstMatch(of: /!\[([^\]\n]*)\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"\n]*")?\s*\)/) {
      guard rest[..<match.range.lowerBound].allSatisfy(\.isWhitespace) else { return nil }
      images.append(Image(alt: String(match.1), source: String(match.2 ?? match.3 ?? "")))
      rest = rest[match.range.upperBound...]
    }
    return images.isEmpty || !rest.allSatisfy(\.isWhitespace) ? nil : images
  }
}

/// Images an agent shows in its own message: a line of nothing but
/// `![alt](/absolute/path.png)`. Anything else — an image mid-sentence, a web
/// or relative image — stays text, so a message can't make the app contact a server.
public enum AgentImageLine {
  public enum Segment: Equatable, Sendable {
    case text(String)
    /// `line` is the markdown as written, what find and copy see.
    case images([MarkdownImageLine.Image], line: String)
  }

  /// The line's images when it is only images and every one is an absolute local path.
  public static func images(in line: String) -> [MarkdownImageLine.Image]? {
    guard let images = MarkdownImageLine.images(in: line), images.allSatisfy({ isLocalPath($0.source) }) else {
      return nil
    }
    return images
  }

  /// `/…` (not `//host`), or a Windows drive path `C:\…` / `C:/…`.
  public static func isLocalPath(_ source: String) -> Bool {
    if source.hasPrefix("/") { return !source.hasPrefix("//") }
    return source.prefixMatch(of: /[A-Za-z]:[\\\/]/) != nil
  }

  /// A paragraph split around its image lines; nil when it has none.
  public static func segments(_ paragraph: String) -> [Segment]? {
    var segments: [Segment] = []
    var text: [Substring] = []
    var found = false
    for line in paragraph.split(separator: "\n", omittingEmptySubsequences: false) {
      if let images = images(in: String(line)) {
        if !text.isEmpty { segments.append(.text(text.joined(separator: "\n"))) }
        text = []
        segments.append(.images(images, line: String(line)))
        found = true
      } else {
        text.append(line)
      }
    }
    guard found else { return nil }
    if !text.isEmpty { segments.append(.text(text.joined(separator: "\n"))) }
    return segments
  }

  /// Every image a message's markdown draws, in order: the viewer pages across them. Fenced code has none.
  public static func all(in markdown: String) -> [MarkdownImageLine.Image] {
    MarkdownBlock.parse(markdown).flatMap { block -> [MarkdownImageLine.Image] in
      guard case .paragraph(let text) = block, let segments = segments(text) else { return [] }
      return segments.flatMap { segment -> [MarkdownImageLine.Image] in
        if case .images(let images, _) = segment { images } else { [] }
      }
    }
  }
}
