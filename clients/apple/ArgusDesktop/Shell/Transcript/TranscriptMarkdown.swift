import AppKit
import ArgusCore
import ArgusSyntax
import ArgusUI

/// Transcript text as one attributed string per message, so a single TextKit 2
/// view can select, copy, search and link across the whole message.
///
/// Block structure comes from the same `MarkdownBlock` parser iOS uses; inline
/// formatting from `AttributedString(markdown:)`. A code fence is one paragraph
/// joined by line separators, so it lays out as one fragment and draws one box.
enum TranscriptMarkdown {
  static let lineSeparator = "\u{2028}"

  static func render(markdown source: String) -> TranscriptRendered {
    var parts: [TranscriptRendered.Part] = []
    var prose = NSMutableAttributedString()
    func flush() {
      guard prose.length > 0 else { return }
      linkify(prose, mentions: false)
      parts.append(.prose(prose))
      prose = NSMutableAttributedString()
    }
    for block in MarkdownBlock.parse(source) {
      if case .code(let language, let body) = block, language?.lowercased() == "mermaid" {
        flush()
        parts.append(.diagram(source: body))
        continue
      }
      if case .code(let language, let body) = block {
        flush()
        parts.append(.code(language: language.flatMap { $0.isEmpty ? nil : $0 }, text: code(body, language: language)))
        continue
      }
      if case .table(let columns, let rows) = block {
        flush()
        parts.append(.code(language: nil, text: table(columns: columns, rows: rows)))
        continue
      }
      // A line of only images an agent shows by path: drawn in its place.
      if case .paragraph(let text) = block, let segments = AgentImageLine.segments(text) {
        for segment in segments {
          switch segment {
          case .text(let text):
            if prose.length > 0 { prose.append(NSAttributedString(string: "\n")) }
            prose.append(render(.paragraph(text)))
          case .images(let images, let line):
            flush()
            parts.append(.images(images, line: line))
          }
        }
        continue
      }
      if prose.length > 0 { prose.append(NSAttributedString(string: "\n")) }
      prose.append(render(block))
    }
    flush()
    return TranscriptRendered(parts: parts, references: EntityLink.extract(from: source))
  }

  /// What the user typed, verbatim: markdown in a prompt is usually literal. A
  /// teammate's `@handle` is a pill to it, and a deleted one's stays plain text
  /// rather than a file link (spec/composites/teammate-mentions.md).
  static func render(
    userText: String, recorded: [RemoteMessageMention]? = nil, teammates: [String: TeammateMentions.Target] = [:]
  ) -> TranscriptRendered {
    let base: [NSAttributedString.Key: Any] = [
      .font: TranscriptStyle.body, .foregroundColor: TranscriptStyle.text,
      .paragraphStyle: TranscriptStyle.paragraph(),
    ]
    let out = NSMutableAttributedString(string: userText, attributes: base)
    let mentions = TeammateMentions.mentions(in: userText, recorded: recorded, teammates: teammates)
    for mention in mentions.reversed() {
      guard let target = mention.target else {
        out.addAttribute(.transcriptPlainMention, value: true, range: mention.range)
        continue
      }
      let range = mention.range
      guard let url = URL(string: TeammateMentions.url(for: target)), let entity = EntityLink(url: url) else {
        continue
      }
      var attributes = base
      attributes[.transcriptEntityLink] = url
      let pill = NSMutableAttributedString(
        attributedString: pillLead(entity, url: url, font: TranscriptStyle.body, base: base))
      pill.append(NSAttributedString(string: target.name, attributes: attributes))
      pill.append(pillPad(url: url, base: base))
      out.replaceCharacters(in: range, with: pill)
    }
    linkify(out, mentions: true)
    return TranscriptRendered(parts: [.prose(out)])
  }

  /// A fenced block's body, highlighted for its language and never wrapped.
  static func code(_ body: String, language: String?) -> NSAttributedString {
    let style = NSMutableParagraphStyle()
    style.lineHeightMultiple = 1.08
    let out = NSMutableAttributedString(
      string: body.hasSuffix("\n") ? String(body.dropLast()) : body,
      attributes: [.font: TranscriptStyle.code, .foregroundColor: TranscriptStyle.secondary, .paragraphStyle: style])
    highlight(out, language: language)
    linkify(out, mentions: false)
    return out
  }

  /// The shared tree-sitter highlighter's runs as colours; a diff, which has no
  /// grammar, gets its added and removed lines marked.
  private static func highlight(_ code: NSMutableAttributedString, language: String?) {
    guard let language else { return }
    if let syntax = SyntaxLanguage(languageName: language) {
      guard let runs = CodeBlockHighlighting.runsNow(for: code.string, language: syntax) else { return }
      let bold = NSFont.monospacedSystemFont(ofSize: TranscriptStyle.code.pointSize, weight: .bold)
      for run in runs where NSMaxRange(run.range) <= code.length {
        code.addAttribute(
          .foregroundColor, value: TranscriptStyle.syntax[run.capture] ?? TranscriptStyle.secondary, range: run.range)
        if run.capture.isBold { code.addAttribute(.font, value: bold, range: run.range) }
      }
    } else if ["diff", "patch"].contains(language.lowercased()) {
      let text = code.string as NSString
      for line in CodeBlockHighlighting.lineRanges(of: text) where line.length > 0 {
        let head = text.substring(with: line)
        let color: NSColor? =
          head.hasPrefix("@@") ? TranscriptStyle.syntax[.keyword]
          : head.hasPrefix("+++") || head.hasPrefix("---") ? TranscriptStyle.muted
          : head.hasPrefix("+") ? TranscriptStyle.inserted
          : head.hasPrefix("-") ? TranscriptStyle.error : nil
        if let color { code.addAttribute(.foregroundColor, value: color, range: line) }
      }
    }
  }

  /// Tool output and commands: monospaced, linkified, no markdown.
  static func render(plain text: String, color: NSColor = TranscriptStyle.secondary) -> NSAttributedString {
    let out = NSMutableAttributedString(
      string: text,
      attributes: [.font: TranscriptStyle.code, .foregroundColor: color,
                   .paragraphStyle: TranscriptStyle.paragraph(spacing: 0, lineHeight: 1.08)])
    linkify(out, mentions: false)
    return out
  }

  // MARK: Blocks

  private static func render(_ block: MarkdownBlock) -> NSAttributedString {
    switch block {
    case .heading(let level, let text):
      let size: CGFloat = level == 1 ? 17 : level == 2 ? 15 : 13
      return inline(text, font: .systemFont(ofSize: size, weight: .bold), spacing: 6)
    case .paragraph(let text):
      return inline(text, font: TranscriptStyle.body)
    case .code(_, let body):
      // Split out by `render(markdown:)`; a fence never reaches here.
      return NSAttributedString(string: body)
    case .quote(let text):
      let out = NSMutableAttributedString(attributedString: inline(text, font: TranscriptStyle.body, indent: 12))
      out.addAttributes(
        [.transcriptBlock: TranscriptBlock.quote.rawValue, .foregroundColor: TranscriptStyle.secondary],
        range: NSRange(location: 0, length: out.length))
      return out
    case .list(let items, let ordered, let start, let levels):
      let out = NSMutableAttributedString()
      let markers = MarkdownBlock.listMarkers(
        count: items.count, ordered: ordered, start: start, levels: levels)
      // A marker wider than its tab stop ("22.") overflows the tab and loses the item's text.
      let widest = markers.map { ($0.marker as NSString).size(withAttributes: [.font: TranscriptStyle.body]).width }
        .max() ?? 0
      let column = max(18, ceil(widest) + 6)
      for (index, item) in items.enumerated() {
        if index > 0 { out.append(NSAttributedString(string: "\n")) }
        let (depth, marker) = markers[index]
        let nest = CGFloat(depth) * 16
        let line = NSMutableAttributedString(
          string: "\(marker)\t",
          attributes: [.font: TranscriptStyle.body, .foregroundColor: TranscriptStyle.secondary])
        line.append(inline(item, font: TranscriptStyle.body))
        line.addAttribute(
          .paragraphStyle,
          value: TranscriptStyle.paragraph(
            spacing: index == items.count - 1 ? 6 : 2, indent: nest + column, tabStops: [nest + column],
            firstLineIndent: nest),
          range: NSRange(location: 0, length: line.length))
        out.append(line)
      }
      return out
    case .table:
      // Split out by `render(markdown:)`, like a fence.
      return NSAttributedString()
    case .rule:
      return NSAttributedString(
        string: "\u{00A0}",
        attributes: [.transcriptBlock: TranscriptBlock.rule.rawValue, .font: TranscriptStyle.body,
                     .paragraphStyle: TranscriptStyle.paragraph()])
    }
  }

  /// Columns on tab stops in a box that scrolls sideways, like a fence. A long
  /// cell is broken into lines here, since wrapping would restart it at the margin.
  private static func table(columns: [String], rows: [[String]]) -> NSAttributedString {
    let headerFont = NSFont.systemFont(ofSize: TextScale.shared(TranscriptStyle.bodySize), weight: .semibold)
    let all = [columns.map { inline($0, font: headerFont) }] + rows.map { $0.map { inline($0, font: TranscriptStyle.body) } }
    let count = all.map(\.count).max() ?? 0
    let wrapped = all.map { cells in (0..<count).map { cells.indices.contains($0) ? lines(of: cells[$0], width: 280) : [] } }
    var stops: [CGFloat] = []
    var x: CGFloat = 0
    for column in 0..<count {
      if column > 0 { stops.append(x) }
      let widest = wrapped.flatMap { $0[column] }.map { ceil($0.size().width) }.max() ?? 0
      x += widest + 24
    }

    let out = NSMutableAttributedString()
    for (index, cells) in wrapped.enumerated() {
      let style = NSMutableParagraphStyle()
      style.tabStops = stops.map { NSTextTab(textAlignment: .left, location: $0) }
      style.lineSpacing = 2
      style.paragraphSpacing = index == 0 ? 8 : 6
      let row = NSMutableAttributedString()
      for line in 0..<(cells.map(\.count).max() ?? 0) {
        if line > 0 { row.append(NSAttributedString(string: lineSeparator)) }
        for (column, cell) in cells.enumerated() {
          if column > 0 { row.append(NSAttributedString(string: "\t")) }
          if cell.indices.contains(line) { row.append(cell[line]) }
        }
      }
      row.addAttribute(.paragraphStyle, value: style, range: NSRange(location: 0, length: row.length))
      if index > 0 { out.append(NSAttributedString(string: "\n")) }
      out.append(row)
    }
    linkify(out, mentions: false)
    return out
  }

  /// A cell's text broken into lines no wider than `width`.
  private static func lines(of cell: NSAttributedString, width: CGFloat) -> [NSAttributedString] {
    let typesetter = CTTypesetterCreateWithAttributedString(cell)
    var out: [NSAttributedString] = []
    var start = 0
    while start < cell.length {
      let length = CTTypesetterSuggestLineBreak(typesetter, start, Double(width))
      guard length > 0 else { break }
      let line = NSMutableAttributedString(attributedString: cell.attributedSubstring(from: NSRange(location: start, length: length)))
      while let last = line.string.unicodeScalars.last, CharacterSet.whitespacesAndNewlines.contains(last) {
        line.deleteCharacters(in: NSRange(location: line.length - 1, length: 1))
      }
      out.append(line)
      start += length
    }
    return out
  }

  // MARK: Inline

  private static func inline(
    _ source: String, font: NSFont, spacing: CGFloat = 6, indent: CGFloat = 0
  ) -> NSAttributedString {
    var options = AttributedString.MarkdownParsingOptions()
    options.interpretedSyntax = .inlineOnlyPreservingWhitespace
    let base: [NSAttributedString.Key: Any] = [
      .font: font, .foregroundColor: TranscriptStyle.text,
      .paragraphStyle: TranscriptStyle.paragraph(spacing: spacing, indent: indent),
    ]
    guard let parsed = try? AttributedString(markdown: source, options: options) else {
      return NSAttributedString(string: source, attributes: base)
    }
    let out = NSMutableAttributedString()
    var pillURL: URL?
    for run in parsed.runs {
      if let link = run.link, let entity = EntityLink(url: link) {
        // A pill per link, however many runs its label spans.
        if pillURL != link { out.append(pillLead(entity, url: link, font: font, base: base)) }
        pillURL = link
        var attributes = base
        attributes[.transcriptEntityLink] = link
        out.append(NSAttributedString(string: String(parsed[run.range].characters), attributes: attributes))
        continue
      }
      if pillURL != nil { out.append(pillPad(url: pillURL, base: base)) }
      pillURL = nil
      var attributes = base
      let intent = run.inlinePresentationIntent ?? []
      var traits: NSFontDescriptor.SymbolicTraits = []
      if intent.contains(.stronglyEmphasized) { traits.insert(.bold) }
      if intent.contains(.emphasized) { traits.insert(.italic) }
      if intent.contains(.code) {
        attributes[.font] = NSFont.monospacedSystemFont(ofSize: font.pointSize - 1, weight: .regular)
        attributes[.backgroundColor] = TranscriptStyle.inlineCodeBackground
        attributes[.foregroundColor] = TranscriptStyle.accent
      } else if !traits.isEmpty {
        let descriptor = font.fontDescriptor.withSymbolicTraits(font.fontDescriptor.symbolicTraits.union(traits))
        attributes[.font] = NSFont(descriptor: descriptor, size: font.pointSize) ?? font
      }
      if intent.contains(.strikethrough) {
        attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
      }
      if let link = run.link {
        attributes[.link] = link
      } else if let url = run.imageURL, ["http", "https"].contains(url.scheme?.lowercased()) {
        // A web image stays a link, never loaded.
        attributes[.link] = url
      }
      out.append(NSAttributedString(string: String(parsed[run.range].characters), attributes: attributes))
    }
    if pillURL != nil { out.append(pillPad(url: pillURL, base: base)) }
    return out
  }

  /// A pill's leading padding and glyph; the view draws its capsule behind `.transcriptEntityLink`.
  private static func pillLead(
    _ entity: EntityLink, url: URL, font: NSFont, base: [NSAttributedString.Key: Any]
  ) -> NSAttributedString {
    let out = NSMutableAttributedString(attributedString: pillPad(url: url, base: base))
    if let image = pillGlyph(EntityPillGlyph(entity), font: font) {
      let attachment = NSTextAttachment()
      attachment.image = image
      attachment.bounds = CGRect(
        x: 0, y: ((font.capHeight - image.size.height) / 2).rounded(), width: image.size.width, height: image.size.height)
      let glyph = NSMutableAttributedString(attachment: attachment)
      glyph.addAttributes(base, range: NSRange(location: 0, length: glyph.length))
      glyph.addAttribute(.transcriptEntityLink, value: url, range: NSRange(location: 0, length: glyph.length))
      out.append(glyph)
      out.append(pillPad(url: url, base: base))
    }
    return out
  }

  private static func pillGlyph(_ glyph: EntityPillGlyph, font: NSFont) -> NSImage? {
    switch glyph {
    case .symbol(let name):
      let config = NSImage.SymbolConfiguration(pointSize: font.pointSize - 2, weight: .semibold)
        .applying(NSImage.SymbolConfiguration(paletteColors: [TranscriptStyle.accent]))
      return NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(config)
    case .octicon(let name, let tint):
      guard let template = EntityPillGlyph.octiconImage(name) else { return nil }
      let color = TranscriptStyle.pillTint(tint)
      let side = font.pointSize - 1
      // Drawn at draw time, so the dynamic tint follows the appearance.
      return NSImage(size: NSSize(width: side, height: side), flipped: false) { rect in
        template.draw(in: rect)
        color.set()
        rect.fill(using: .sourceAtop)
        return true
      }
    }
  }

  private static func pillPad(url: URL?, base: [NSAttributedString.Key: Any]) -> NSAttributedString {
    var attributes = base
    attributes[.transcriptEntityLink] = url
    return NSAttributedString(string: "\u{202F}", attributes: attributes)
  }

  /// Paths and bare URLs become links, except where markdown already made one.
  private static func linkify(_ string: NSMutableAttributedString, mentions: Bool) {
    let text = string.string
    let matches = mentions ? FileLinks.mentionMatches(in: text) : FileLinks.matches(in: text)
    for match in matches {
      var linked = false
      string.enumerateAttributes(in: match.range) { attributes, _, stop in
        if attributes[.link] != nil || attributes[.transcriptPlainMention] != nil { linked = true; stop.pointee = true }
      }
      guard !linked else { continue }
      if let url = FileLinks.url(for: match.kind) { string.addAttribute(.link, value: url, range: match.range) }
    }
  }
}

/// A message's text as the transcript lays it out: prose runs, and fenced code
/// in blocks of its own that scroll sideways. `string` is all of it joined by
/// newlines, the space find and selection count in.
final class TranscriptRendered {
  enum Part {
    case prose(NSAttributedString)
    case code(language: String?, text: NSAttributedString)
    /// A Mermaid diagram, drawn; its source is what find and copy see.
    case diagram(source: String)
    /// A line of images an agent shows by path, drawn; the line as written is what find and copy see.
    case images([MarkdownImageLine.Image], line: String)

    var text: NSAttributedString {
      switch self {
      case .prose(let text), .code(_, let text): text
      case .diagram(let source): NSAttributedString(string: source)
      case .images(_, let line): NSAttributedString(string: line)
      }
    }
  }

  let parts: [Part]
  /// What a reply links to, drawn as live cards under it; a message with any is hosted, not plain text.
  let references: [EntityReference]
  /// Where each part starts in `string`.
  let offsets: [Int]
  let string: String

  init(parts: [Part], references: [EntityReference] = []) {
    self.parts = parts
    self.references = references
    var offsets: [Int] = []
    var offset = 0
    for part in parts {
      offsets.append(offset)
      offset += part.text.length + 1
    }
    self.offsets = offsets
    string = parts.map(\.text.string).joined(separator: "\n")
  }

  var length: Int { (string as NSString).length }

  /// Whether a part's height waits on a diagram drawing.
  var hasDiagram: Bool {
    parts.contains { if case .diagram = $0 { true } else { false } }
  }

  /// Every image the message's lines show, in order: the viewer pages across them.
  lazy var images: [MarkdownImageLine.Image] = parts.flatMap { part -> [MarkdownImageLine.Image] in
    if case .images(let images, _) = part { images } else { [] }
  }
}

extension NSAttributedString.Key {
  /// A deleted teammate's `@handle` in what a person typed: plain text, never a file link.
  static let transcriptPlainMention = NSAttributedString.Key("argus.transcriptPlainMention")
}
