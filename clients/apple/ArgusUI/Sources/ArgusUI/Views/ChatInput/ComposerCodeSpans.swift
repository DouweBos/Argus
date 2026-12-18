import Foundation

/// One code span in the composer's draft. UTF-16 ranges into the draft.
struct ComposerCodeSpan: Equatable {
  /// The whole span, backticks included.
  var range: NSRange
  /// What draws dimmed: an inline span's backtick runs, a fence's opening line (its language
  /// hint with it) and its closing line.
  var markers: [NSRange]
  /// The code itself: between the backtick runs, or a fence's lines between its fence lines.
  var body: NSRange
  /// A fence's language hint, the first word after its backticks.
  var language: String?
  var isFence: Bool
}

/// Where the composer's draft has markdown code, so the field can draw it as code while you
/// type: `inline` spans (a run of backticks closed by a run of the same length on the same line)
/// and ``` fenced blocks, which run to their closing fence or, still being typed, to the end.
/// The text itself is never changed.
enum ComposerCodeSpans {
  /// UTF-16 ranges, in order and non-overlapping.
  static func ranges(in text: String) -> [NSRange] { spans(in: text).map(\.range) }

  /// The spans in order, non-overlapping.
  static func spans(in text: String) -> [ComposerCodeSpan] {
    let chars = Array(text.utf16)
    var spans: [ComposerCodeSpan] = []
    var lineStart = 0
    while lineStart < chars.count {
      let lineEnd = Self.lineEnd(chars, from: lineStart)
      if let fence = openingFence(chars, lineStart, lineEnd) {
        var close = lineEnd + 1
        var closing: NSRange?
        while close < chars.count {
          let closeEnd = Self.lineEnd(chars, from: close)
          if isClosingFence(chars, close, closeEnd, length: fence.length) {
            closing = NSRange(location: close, length: closeEnd - close)
            break
          }
          close = closeEnd + 1
        }
        let end = closing.map(NSMaxRange) ?? chars.count
        let bodyStart = min(lineEnd + 1, end)
        let bodyEnd = closing.map { max(bodyStart, $0.location - 1) } ?? end
        spans.append(
          ComposerCodeSpan(
            range: NSRange(location: lineStart, length: end - lineStart),
            markers: [NSRange(location: lineStart, length: lineEnd - lineStart)] + (closing.map { [$0] } ?? []),
            body: NSRange(location: bodyStart, length: bodyEnd - bodyStart),
            language: language(chars, from: fence.infoStart, to: lineEnd), isFence: true))
        lineStart = end + 1
        continue
      }
      inlineSpans(chars, lineStart, lineEnd, into: &spans)
      lineStart = lineEnd + 1
    }
    return spans
  }

  private static let backtick: UInt16 = 0x60
  private static let newline: UInt16 = 0x0A
  private static let space: UInt16 = 0x20
  private static let tab: UInt16 = 0x09
  private static let carriageReturn: UInt16 = 0x0D

  private static func lineEnd(_ chars: [UInt16], from start: Int) -> Int {
    var index = start
    while index < chars.count, chars[index] != newline { index += 1 }
    return index
  }

  private static func run(_ chars: [UInt16], at start: Int, until end: Int) -> Int {
    var index = start
    while index < end, chars[index] == backtick { index += 1 }
    return index - start
  }

  /// Up to three spaces, three or more backticks, and an info string without a backtick.
  private static func openingFence(_ chars: [UInt16], _ start: Int, _ end: Int) -> (length: Int, infoStart: Int)? {
    var index = start
    while index < end, index - start < 3, chars[index] == space { index += 1 }
    let length = run(chars, at: index, until: end)
    guard length >= 3, !chars[(index + length)..<end].contains(backtick) else { return nil }
    return (length, index + length)
  }

  /// The info string's first word, if any.
  private static func language(_ chars: [UInt16], from start: Int, to end: Int) -> String? {
    let isBlank: (UInt16) -> Bool = { $0 == space || $0 == tab || $0 == carriageReturn }
    guard let first = chars[start..<end].firstIndex(where: { !isBlank($0) }) else { return nil }
    let last = chars[first..<end].firstIndex(where: isBlank) ?? end
    return String(utf16CodeUnits: Array(chars[first..<last]), count: last - first)
  }

  private static func isClosingFence(_ chars: [UInt16], _ start: Int, _ end: Int, length: Int) -> Bool {
    var index = start
    while index < end, index - start < 3, chars[index] == space { index += 1 }
    let run = run(chars, at: index, until: end)
    guard run >= length else { return false }
    return chars[(index + run)..<end].allSatisfy { $0 == space || $0 == tab || $0 == carriageReturn }
  }

  private static func inlineSpans(_ chars: [UInt16], _ start: Int, _ end: Int, into spans: inout [ComposerCodeSpan]) {
    var index = start
    while index < end {
      guard chars[index] == backtick else {
        index += 1
        continue
      }
      let length = run(chars, at: index, until: end)
      var search = index + length
      var closed: Int?
      while search < end {
        guard chars[search] == backtick else {
          search += 1
          continue
        }
        let candidate = run(chars, at: search, until: end)
        if candidate == length {
          closed = search + candidate
          break
        }
        search += candidate
      }
      if let closed {
        spans.append(
          ComposerCodeSpan(
            range: NSRange(location: index, length: closed - index),
            markers: [NSRange(location: index, length: length), NSRange(location: closed - length, length: length)],
            body: NSRange(location: index + length, length: closed - index - 2 * length), language: nil,
            isFence: false))
        index = closed
      } else {
        index += length
      }
    }
  }
}
