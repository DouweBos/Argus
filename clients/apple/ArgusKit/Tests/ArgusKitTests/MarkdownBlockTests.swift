import Foundation
import Testing
@testable import ArgusKit

/// Block structure is where a hand-rolled markdown renderer goes wrong, and
/// it goes wrong silently — an unrecognised block just renders as literal
/// text, which is how tables shipped as rows of pipes.
@Suite("Markdown blocks")
struct MarkdownBlockTests {

  @Test("a pipe row followed by a separator is a table")
  func table() {
    let blocks = MarkdownBlock.parse(
      """
      | Column | Holds |
      |---|---|
      | Sidebar | the five sections |
      | Detail | what you're reading |
      """)
    #expect(blocks.count == 1)
    guard case .table(let columns, let rows) = blocks[0] else {
      Issue.record("expected a table, got \(blocks)")
      return
    }
    #expect(columns == ["Column", "Holds"])
    #expect(rows.count == 2)
    #expect(rows[0] == ["Sidebar", "the five sections"])
    #expect(rows[1] == ["Detail", "what you're reading"])
  }

  @Test("alignment markers in the separator are accepted")
  func alignedTable() {
    let blocks = MarkdownBlock.parse("| a | b |\n|:--|--:|\n| 1 | 2 |")
    guard case .table(let columns, let rows) = blocks.first else {
      Issue.record("expected a table")
      return
    }
    #expect(columns == ["a", "b"])
    #expect(rows == [["1", "2"]])
  }

  @Test("pipes without a separator stay prose")
  func pipesAreNotAlwaysTables() {
    let blocks = MarkdownBlock.parse("| this is just | text")
    guard case .paragraph = blocks.first else {
      Issue.record("expected a paragraph, got \(blocks)")
      return
    }
  }

  @Test("a table ends where its rows end")
  func tableTerminates() {
    let blocks = MarkdownBlock.parse("| a |\n|---|\n| 1 |\n\nAfter the table.")
    #expect(blocks.count == 2)
    guard case .table = blocks[0], case .paragraph(let text) = blocks[1] else {
      Issue.record("expected table then paragraph, got \(blocks)")
      return
    }
    #expect(text == "After the table.")
  }

  @Test("headings, rules, quotes and fences")
  func otherBlocks() {
    let blocks = MarkdownBlock.parse(
      """
      ## Heading

      > quoted

      ---

      ```swift
      let x = 1
      ```
      """)
    #expect(blocks.count == 4)
    guard case .heading(let level, let text) = blocks[0] else {
      Issue.record("expected a heading")
      return
    }
    #expect(level == 2)
    #expect(text == "Heading")
    guard case .quote("quoted") = blocks[1] else {
      Issue.record("expected a quote")
      return
    }
    guard case .rule = blocks[2] else {
      Issue.record("expected a rule")
      return
    }
    guard case .code(let language, let body) = blocks[3] else {
      Issue.record("expected a fence")
      return
    }
    #expect(language == "swift")
    #expect(body == "let x = 1")
  }

  @Test("ordered and unordered lists don't merge")
  func lists() {
    let blocks = MarkdownBlock.parse("- one\n- two\n\n1. first\n2. second")
    #expect(blocks.count == 2)
    guard case .list(let bullets, false, _, _) = blocks[0],
      case .list(let numbered, true, _, _) = blocks[1]
    else {
      Issue.record("expected an unordered then an ordered list, got \(blocks)")
      return
    }
    #expect(bullets == ["one", "two"])
    #expect(numbered == ["first", "second"])
  }

  @Test("an ordered list keeps the agent's numbering across headings")
  func orderedListStart() {
    let blocks = MarkdownBlock.parse("## Fix\n1. a\n2. b\n## More\n3. c\n- x\n4. d")
    #expect(blocks[1] == .list(items: ["a", "b"], ordered: true, start: 1))
    #expect(blocks[3] == .list(items: ["c"], ordered: true, start: 3))
    #expect(blocks[4] == .list(items: ["x"], ordered: false))
    #expect(blocks[5] == .list(items: ["d"], ordered: true, start: 4))
  }

  @Test("an unclosed fence still yields its body")
  func unclosedFence() {
    let blocks = MarkdownBlock.parse("```\nstill code")
    guard case .code(let language, let body) = blocks.first else {
      Issue.record("expected a fence")
      return
    }
    #expect(language == nil)
    #expect(body == "still code")
  }

  @Test("a loose ordered list with indented continuations stays one list")
  func looseOrderedList() {
    let blocks = MarkdownBlock.parse(
      """
      1. **First** thing.
         It continues here.

      2. Second thing.

      3. Third thing.

      All done.
      """)
    #expect(blocks.count == 2)
    guard case .list(let items, let ordered, _, _) = blocks[0] else {
      Issue.record("expected a list, got \(blocks)")
      return
    }
    #expect(ordered)
    #expect(items == ["**First** thing.\nIt continues here.", "Second thing.", "Third thing."])
    #expect(blocks[1] == .paragraph("All done."))
  }

  @Test("a table indented under a list item renders as a table after the list")
  func tableUnderListItem() {
    let blocks = MarkdownBlock.parse(
      """
      - **Junction pieces:** on Aeolia today:

        | Type | Count |
        |---|---|
        | T-junction | 6 |
      - **New models:** kerb stones.
      """)
    #expect(
      blocks == [
        .list(items: ["**Junction pieces:** on Aeolia today:"], ordered: false),
        .table(columns: ["Type", "Count"], rows: [["T-junction", "6"]]),
        .list(items: ["**New models:** kerb stones."], ordered: false),
      ])
  }

  @Test("indented items nest under their parent and keep their own numbers")
  func nestedList() {
    let blocks = MarkdownBlock.parse(
      """
      1. Materials island-wide:
         - grass
           - verges
         - walls
      2. Then the climbs:
         1. Alpe
         2. Col
      3. Done.
      """)
    #expect(
      blocks == [
        .list(
          items: ["Materials island-wide:", "grass", "verges", "walls", "Then the climbs:", "Alpe", "Col", "Done."],
          ordered: true,
          levels: [
            .init(depth: 0), .init(depth: 1), .init(depth: 2), .init(depth: 1),
            .init(depth: 0), .init(depth: 1, marker: "1."), .init(depth: 1, marker: "2."), .init(depth: 0),
          ])
      ])
    guard case .list(let items, let ordered, let start, let levels) = blocks[0] else { return }
    let markers = MarkdownBlock.listMarkers(count: items.count, ordered: ordered, start: start, levels: levels)
    #expect(markers.map(\.marker) == ["1.", "◦", "▪", "◦", "2.", "1.", "2.", "3."])
  }
}
