import Foundation
import Testing

@testable import ArgusUI

@Suite("ComposerCodeSpans")
struct ComposerCodeSpansTests {
  /// The spans as the text they cover, which reads better than offsets.
  private func spans(_ text: String) -> [String] {
    ComposerCodeSpans.ranges(in: text).map { (text as NSString).substring(with: $0) }
  }

  @Test func inlineSpansKeepTheirBackticks() {
    #expect(spans("run `pnpm lint` then `git push`") == ["`pnpm lint`", "`git push`"])
  }

  @Test func anUnclosedSpanIsPlainText() {
    #expect(spans("half `open") == [])
    #expect(spans("`a\nb`") == [])
  }

  @Test func aSpanClosesOnlyOnARunOfTheSameLength() {
    #expect(spans("``has ` inside`` and `x`") == ["``has ` inside``", "`x`"])
  }

  @Test func aFenceRunsToItsClosingLine() {
    let text = "look:\n```swift\nlet a = `b`\n```\nafter `c`"
    #expect(spans(text) == ["```swift\nlet a = `b`\n```", "`c`"])
  }

  @Test func anUnclosedFenceRunsToTheEnd() {
    #expect(spans("before\n```\ncode still being typed") == ["```\ncode still being typed"])
  }

  @Test func aFenceClosesOnACRLFLine() {
    #expect(spans("```\r\ncode\r\n```\r\nafter") == ["```\r\ncode\r\n```\r"])
  }

  @Test func backticksOnOneLineAreInlineNotAFence() {
    #expect(spans("```inline```") == ["```inline```"])
  }

  @Test func offsetsAreUTF16() {
    let ranges = ComposerCodeSpans.ranges(in: "🙂 `x`")
    #expect(ranges == [NSRange(location: 3, length: 3)])
  }

  @Test func aFenceNamesItsLanguage() {
    #expect(ComposerCodeSpans.spans(in: "```swift title\nx\n```").first?.language == "swift")
    #expect(ComposerCodeSpans.spans(in: "```\nx\n```").first?.language == nil)
    #expect(ComposerCodeSpans.spans(in: "``` ts\r\nx").first?.language == "ts")
  }

  @Test func markersAreTheBackticksAndFenceLines() {
    let text = "a ``b`` c\n```py\nx = 1\n```"
    let spans = ComposerCodeSpans.spans(in: text)
    let ns = text as NSString
    #expect(spans.map { $0.markers.map(ns.substring(with:)) } == [["``", "``"], ["```py", "```"]])
    #expect(spans.map { ns.substring(with: $0.body) } == ["b", "x = 1"])
    #expect(spans.map(\.isFence) == [false, true])
  }

  @Test func anEmptyOrUnclosedFenceHasTheBodyItHas() {
    #expect(ComposerCodeSpans.spans(in: "```\n```").first?.body.length == 0)
    let open = "```js\nlet a"
    #expect(ComposerCodeSpans.spans(in: open).map { (open as NSString).substring(with: $0.body) } == ["let a"])
    #expect(ComposerCodeSpans.spans(in: "```js").first?.body.length == 0)
  }
}
