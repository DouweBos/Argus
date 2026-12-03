import AppKit
import Testing

@testable import Argus

/// A one-word bubble lays its text out at the text's own width, under the wrapping floor.
@MainActor
struct TranscriptBubbleTextTests {
  @Test func aShortWordKeepsItsHeightAtItsHuggedWidth() {
    let rendered = TranscriptMarkdown.render(markdown: "yes")
    let hugged = TranscriptMessageTextView.size(of: rendered, forWidth: nil, fills: false).width
    #expect(hugged < 24)
    let size = TranscriptMessageTextView.size(of: rendered, forWidth: hugged, fills: false)
    #expect(size.height > 0)
  }
}
