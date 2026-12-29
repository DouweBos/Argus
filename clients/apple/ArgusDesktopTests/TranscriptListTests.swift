import AppKit
import Testing

@testable import Argus

/// A list's marker column fits its widest marker, so the tab never overflows and drops the item.
@MainActor
struct TranscriptListTests {
  @Test func twoDigitMarkersFitTheirTabStop() throws {
    let rendered = TranscriptMarkdown.render(markdown: "22. First item\n23. Second item")
    guard case .prose(let text) = try #require(rendered.parts.first) else {
      Issue.record("expected prose")
      return
    }
    let style = try #require(text.attribute(.paragraphStyle, at: 0, effectiveRange: nil) as? NSParagraphStyle)
    let marker = ("23." as NSString).size(withAttributes: [.font: TranscriptStyle.body]).width
    #expect(try #require(style.tabStops.first).location > marker)
    #expect(style.headIndent == style.tabStops.first?.location)
  }
}
