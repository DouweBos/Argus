import Foundation

/// Block-level markdown structure. Inline formatting is left to
/// `AttributedString(markdown:)` at the render site — this only decides what
/// is a heading, a list, a fence, a table or a paragraph.
public enum MarkdownBlock: Equatable, Sendable {
  case heading(level: Int, text: String)
  case paragraph(String)
  case code(language: String?, body: String)
  case quote(String)
  /// `start` is the first item's own number: agents refer back to it, so it's never renumbered from 1.
  /// `levels` runs parallel to `items` and is empty when nothing is nested.
  case list(items: [String], ordered: Bool, start: Int = 1, levels: [ListLevel] = [])
  case table(columns: [String], rows: [[String]])
  case rule

  /// A list item's nesting. A nested numbered item keeps its own number as `marker`.
  public struct ListLevel: Equatable, Sendable {
    public let depth: Int
    public let marker: String?

    public init(depth: Int, marker: String? = nil) {
      self.depth = depth
      self.marker = marker
    }
  }

  /// Each item's depth and the marker to draw: top-level items count from `start`, nested ones use their own.
  public static func listMarkers(
    count: Int, ordered: Bool, start: Int, levels: [ListLevel]
  ) -> [(depth: Int, marker: String)] {
    var topIndex = 0
    return (0..<count).map { index in
      let level = levels.indices.contains(index) ? levels[index] : ListLevel(depth: 0)
      guard level.depth == 0 else {
        return (level.depth, level.marker ?? (level.depth == 1 ? "◦" : "▪"))
      }
      defer { topIndex += 1 }
      return (0, ordered ? "\(start + topIndex)." : "•")
    }
  }

  /// `|---|:--:|` and friends — the row that turns pipes into a table.
  public static func isTableSeparator(_ line: String) -> Bool {
    let trimmed = line.trimmingCharacters(in: .whitespaces)
    guard trimmed.contains("-"), trimmed.hasPrefix("|") || trimmed.hasPrefix("-") else {
      return false
    }
    return trimmed.allSatisfy { "|-: \t".contains($0) }
  }

  public static func cells(_ line: String) -> [String] {
    var trimmed = line.trimmingCharacters(in: .whitespaces)
    if trimmed.hasPrefix("|") { trimmed.removeFirst() }
    if trimmed.hasSuffix("|") { trimmed.removeLast() }
    return trimmed.components(separatedBy: "|").map {
      $0.trimmingCharacters(in: .whitespaces)
    }
  }

  public static func parse(_ source: String) -> [MarkdownBlock] {
    var blocks: [MarkdownBlock] = []
    var paragraph: [String] = []
    var listItems: [String] = []
    var listOrdered = false
    var listStart = 1
    var listLevels: [ListLevel] = []
    /// The indent column of the open item at each depth.
    var listIndents: [Int] = []
    var quote: [String] = []

    func flushParagraph() {
      guard !paragraph.isEmpty else { return }
      blocks.append(.paragraph(paragraph.joined(separator: "\n")))
      paragraph = []
    }
    func flushList() {
      guard !listItems.isEmpty else { return }
      let nested = listLevels.contains { $0.depth > 0 }
      blocks.append(
        .list(items: listItems, ordered: listOrdered, start: listStart, levels: nested ? listLevels : []))
      listItems = []
      listLevels = []
      listIndents = []
      listStart = 1
    }
    func flushQuote() {
      guard !quote.isEmpty else { return }
      blocks.append(.quote(quote.joined(separator: "\n")))
      quote = []
    }
    func flushAll() {
      flushParagraph()
      flushList()
      flushQuote()
    }

    var lines = source.components(separatedBy: "\n")[...]
    /// A blank line inside a list: the list goes on if an item or an indented
    /// continuation follows, and ends at anything else.
    var blankInList = false
    while let line = lines.first {
      lines = lines.dropFirst()

      if !listItems.isEmpty {
        let isBlank = line.trimmingCharacters(in: .whitespaces).isEmpty
        let indented = line.hasPrefix("  ") || line.hasPrefix("\t")
        if isBlank {
          blankInList = true
          continue
        }
        // Items hold text only, so a table under one ends the list and renders as its own block.
        let opensTable =
          line.trimmingCharacters(in: .whitespaces).hasPrefix("|")
          && lines.first.map(MarkdownBlock.isTableSeparator) == true
        let column = line.prefix { $0 == " " || $0 == "\t" }
          .reduce(0) { $0 + ($1 == "\t" ? 4 : 1) }
        // An item indented past the top level's is a sub-item.
        if let base = listIndents.first, column >= base + 2,
          let match = line.firstMatch(of: /^\s*([-*+]|(\d+)[.)])\s+(.*)$/)
        {
          if column > listIndents.last ?? base {
            listIndents.append(column)
          } else {
            while listIndents.count > 2, let last = listIndents.last, last > column {
              listIndents.removeLast()
            }
          }
          let number = match.2.map { "\($0)." }
          listItems.append(String(match.3))
          listLevels.append(ListLevel(depth: listIndents.count - 1, marker: number))
          blankInList = false
          continue
        }
        // An indented line under an item is that item's continuation.
        if indented, !opensTable, line.firstMatch(of: /^\s*([-*+]|\d+[.)])\s+/) == nil {
          let text = line.trimmingCharacters(in: .whitespaces)
          listItems[listItems.count - 1] += (blankInList ? "\n\n" : "\n") + text
          blankInList = false
          continue
        }
        let isItem = line.trimmingCharacters(in: .whitespaces)
          .firstMatch(of: /^([-*+]|\d+[.)])\s+/) != nil
        if blankInList || opensTable, !isItem { flushList() }
        blankInList = false
      }

      if line.hasPrefix("```") {
        flushAll()
        let language = String(line.dropFirst(3)).trimmingCharacters(in: .whitespaces)
        var body: [String] = []
        while let next = lines.first, !next.hasPrefix("```") {
          body.append(next)
          lines = lines.dropFirst()
        }
        // Drop the closing fence, if the block was actually closed.
        if lines.first?.hasPrefix("```") == true { lines = lines.dropFirst() }
        blocks.append(
          .code(language: language.isEmpty ? nil : language, body: body.joined(separator: "\n")))
        continue
      }

      let trimmed = line.trimmingCharacters(in: .whitespaces)

      // A pipe row is only a table when the next line is its separator;
      // otherwise it is ordinary text that happens to contain pipes.
      if trimmed.hasPrefix("|"), let next = lines.first,
        MarkdownBlock.isTableSeparator(next)
      {
        flushAll()
        let columns = MarkdownBlock.cells(trimmed)
        lines = lines.dropFirst()
        var rows: [[String]] = []
        while let row = lines.first,
          row.trimmingCharacters(in: .whitespaces).hasPrefix("|")
        {
          rows.append(MarkdownBlock.cells(row))
          lines = lines.dropFirst()
        }
        blocks.append(.table(columns: columns, rows: rows))
        continue
      }

      if trimmed.isEmpty {
        flushAll()
        continue
      }
      if trimmed == "---" || trimmed == "***" || trimmed == "___" {
        flushAll()
        blocks.append(.rule)
        continue
      }
      if let match = trimmed.firstMatch(of: /^(#{1,6})\s+(.*)$/) {
        flushAll()
        blocks.append(
          .heading(level: match.1.count, text: String(match.2)))
        continue
      }
      if trimmed.hasPrefix("> ") {
        flushParagraph()
        flushList()
        quote.append(String(trimmed.dropFirst(2)))
        continue
      }
      if let match = trimmed.firstMatch(of: /^[-*+]\s+(.*)$/) {
        flushParagraph()
        flushQuote()
        if !listItems.isEmpty && listOrdered { flushList() }
        listOrdered = false
        listItems.append(String(match.1))
        listLevels.append(ListLevel(depth: 0))
        listIndents = [line.prefix { $0 == " " }.count]
        continue
      }
      if let match = trimmed.firstMatch(of: /^(\d+)[.)]\s+(.*)$/) {
        flushParagraph()
        flushQuote()
        if !listItems.isEmpty && !listOrdered { flushList() }
        if listItems.isEmpty { listStart = Int(match.1) ?? 1 }
        listOrdered = true
        listItems.append(String(match.2))
        listLevels.append(ListLevel(depth: 0))
        listIndents = [line.prefix { $0 == " " }.count]
        continue
      }

      flushList()
      flushQuote()
      paragraph.append(line)
    }
    flushAll()
    return blocks
  }
}
