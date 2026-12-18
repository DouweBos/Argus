import ArgusSyntax
import Foundation
import Synchronization
import SwiftUI

#if canImport(UIKit)
  import UIKit

  typealias PlatformFont = UIFont
#elseif canImport(AppKit)
  import AppKit

  typealias PlatformFont = NSFont
#endif

/// How the composer draws its draft's code, resolved once per theme and text size so that
/// restyling on a keystroke compares the same font and colour objects and rewrites nothing that
/// already looks right.
struct ComposerCodeStyle {
  let base: PlatformFont
  let code: PlatformFont
  let text: PlatformColor
  let muted: PlatformColor
  /// An inline span's tint and a fenced block's box.
  let tint: PlatformColor
  /// A fenced block's lines, inset from its box.
  let fence: NSParagraphStyle
  let syntax: [SyntaxCapture: PlatformColor]

  /// Space between a fenced block's box and its text.
  static let fenceInset: CGFloat = 8
  /// The transcript code block's corner radius (`Theme.radiusSmall`).
  static let boxRadius: CGFloat = 8
  /// The longest fence body highlighted. It is parsed again, on the main thread, on every
  /// keystroke inside it, so a long paste stays plain code and typing keeps up.
  static let maxHighlightedLength = 32 * 1024

  /// What a style is resolved from; a field rebuilds its style only when this changes.
  struct Key: Equatable {
    var theme: Theme
    var size: CGFloat
  }

  init(size: CGFloat, theme: Theme) {
    base = .systemFont(ofSize: size)
    code = .monospacedSystemFont(ofSize: size, weight: .regular)
    text = PlatformColor(theme.text)
    muted = PlatformColor(theme.textMuted)
    tint = PlatformColor(theme.bgTertiary)
    let fence = NSMutableParagraphStyle()
    fence.firstLineHeadIndent = Self.fenceInset
    fence.headIndent = Self.fenceInset
    fence.tailIndent = -Self.fenceInset
    self.fence = fence
    let palette = theme.syntax
    syntax = Dictionary(uniqueKeysWithValues: SyntaxCapture.allCases.map { ($0, PlatformColor(palette.color($0))) })
  }

  /// One stretch of the draft and how it draws.
  struct Run {
    var range: NSRange
    var font: PlatformFont
    var color: PlatformColor
    var tint: PlatformColor?
    var paragraph: NSParagraphStyle?
  }

  /// The whole draft as runs, in order and covering every character.
  func runs(for text: String, spans: [ComposerCodeSpan]) -> [Run] {
    let ns = text as NSString
    var runs: [Run] = []
    var cursor = 0
    func prose(to end: Int) {
      if end > cursor { runs.append(Run(range: NSRange(location: cursor, length: end - cursor), font: base, color: self.text)) }
      cursor = max(cursor, end)
    }
    for span in spans {
      prose(to: span.range.location)
      let tint = span.isFence ? nil : self.tint
      let paragraph = span.isFence ? fence : nil
      var pieces: [(NSRange, PlatformColor)] = span.markers.map { ($0, muted) }
      pieces += bodyColors(ns, span)
      pieces.sort { $0.0.location < $1.0.location }
      for (range, color) in pieces where range.length > 0 {
        if range.location > cursor {
          runs.append(Run(range: NSRange(location: cursor, length: range.location - cursor), font: code, color: self.text, tint: tint, paragraph: paragraph))
        }
        runs.append(Run(range: range, font: code, color: color, tint: tint, paragraph: paragraph))
        cursor = NSMaxRange(range)
      }
      if NSMaxRange(span.range) > cursor {
        runs.append(Run(range: NSRange(location: cursor, length: NSMaxRange(span.range) - cursor), font: code, color: self.text, tint: tint, paragraph: paragraph))
        cursor = NSMaxRange(span.range)
      }
      // The newline after a closing fence ends the fence's last paragraph, and the storage
      // gives a paragraph its first character's style: styling it as prose would differ from
      // the storage on every restyle and rewrite it each time.
      if span.isFence, cursor < ns.length, ns.character(at: cursor) == 0x0A {
        runs.append(Run(range: NSRange(location: cursor, length: 1), font: code, color: self.text, paragraph: fence))
        cursor += 1
      }
    }
    prose(to: ns.length)
    return runs
  }

  /// A known-language fence's syntax runs, in draft coordinates; the rest of a body draws in the text colour.
  private func bodyColors(_ text: NSString, _ span: ComposerCodeSpan) -> [(NSRange, PlatformColor)] {
    guard span.isFence, span.body.length > 0, span.body.length <= Self.maxHighlightedLength,
      let language = span.language.flatMap(SyntaxLanguage.init(languageName:)),
      let runs = Self.highlighted(text.substring(with: span.body), language: language)
    else { return [] }
    var pieces: [(NSRange, PlatformColor)] = []
    var cursor = 0
    for run in runs.sorted(by: { $0.range.location < $1.range.location }) {
      let lower = max(run.range.location, cursor)
      let upper = min(NSMaxRange(run.range), span.body.length)
      guard lower < upper, let color = syntax[run.capture] else { continue }
      pieces.append((NSRange(location: span.body.location + lower, length: upper - lower), color))
      cursor = upper
    }
    return pieces
  }

  /// The composer's own memo of fence bodies' runs: every keystroke in a fence is a new body,
  /// which in the transcript's shared cache would soon wipe the transcript's blocks out of it.
  private static let highlightCache = Mutex<[HighlightKey: [SyntaxRun]?]>([:])
  private static let maxHighlightCacheEntries = 32

  private struct HighlightKey: Hashable {
    let body: String
    let language: SyntaxLanguage
  }

  private static func highlighted(_ body: String, language: SyntaxLanguage) -> [SyntaxRun]? {
    let key = HighlightKey(body: body, language: language)
    if let cached = highlightCache.withLock({ $0[key] }) { return cached }
    let runs = CodeBlockHighlighting.parseNow(body, language: language)
    highlightCache.withLock { cache in
      if cache.count >= maxHighlightCacheEntries { cache.removeAll(keepingCapacity: true) }
      cache[key] = runs
    }
    return runs
  }

  /// Styles `storage` and returns its fenced blocks' ranges, for their boxes. Writes only the
  /// stretches that differ: rewriting the whole draft on every keystroke would throw away its
  /// layout and lay a long paste out again each time.
  @discardableResult
  func apply(to storage: NSTextStorage) -> [NSRange] {
    let spans = ComposerCodeSpans.spans(in: storage.string)
    storage.beginEditing()
    for run in runs(for: storage.string, spans: spans) {
      let range = run.range
      if !storage.has(.font, run.font, in: range) { storage.addAttribute(.font, value: run.font, range: range) }
      if !storage.has(.foregroundColor, run.color, in: range) {
        storage.addAttribute(.foregroundColor, value: run.color, range: range)
      }
      if !storage.has(.backgroundColor, run.tint, in: range) {
        if let tint = run.tint {
          storage.addAttribute(.backgroundColor, value: tint, range: range)
        } else {
          storage.removeAttribute(.backgroundColor, range: range)
        }
      }
      if let paragraph = run.paragraph {
        if !storage.has(.paragraphStyle, paragraph, in: range) {
          storage.addAttribute(.paragraphStyle, value: paragraph, range: range)
        }
      } else if storage.carries(.paragraphStyle, fence, in: range) {
        // Only the fence inset is ours to take back: a text view types its own default
        // paragraph style into prose, and stripping that would rewrite the prose every keystroke.
        storage.removeAttribute(.paragraphStyle, range: range)
      }
    }
    storage.endEditing()
    return spans.filter(\.isFence).map(\.range)
  }

  /// `typing` turned to prose (the body font and text colour, no tint, no fence inset), or nil
  /// when it already is.
  func proseTyping(_ typing: [NSAttributedString.Key: Any]) -> [NSAttributedString.Key: Any]? {
    let inFence = typing[.paragraphStyle] as? NSParagraphStyle == fence
    guard typing[.font] as? PlatformFont != base || typing[.foregroundColor] as? PlatformColor != text
      || typing[.backgroundColor] != nil || inFence
    else { return nil }
    var prose = typing
    prose[.font] = base
    prose[.foregroundColor] = text
    prose[.backgroundColor] = nil
    if inFence { prose[.paragraphStyle] = nil }
    return prose
  }

  /// A fenced block's box from the union of its lines' rects (container coordinates), the full
  /// width of the container, pulled in a point so stacked blocks don't touch.
  static func box(lines: CGRect, containerWidth: CGFloat) -> CGRect {
    CGRect(x: 0, y: lines.minY, width: containerWidth, height: lines.height).insetBy(dx: 0, dy: 1)
  }
}

extension NSAttributedString {
  /// Whether all of `range` carries `value` (or nothing, for `nil`) under `key`.
  fileprivate func has(_ key: NSAttributedString.Key, _ value: NSObject?, in range: NSRange) -> Bool {
    var effective = NSRange()
    let current = attribute(key, at: range.location, longestEffectiveRange: &effective, in: range) as? NSObject
    return current == value && effective == range
  }

  /// Whether any of `range` carries `value` under `key`.
  fileprivate func carries(_ key: NSAttributedString.Key, _ value: NSObject, in range: NSRange) -> Bool {
    var found = false
    enumerateAttribute(key, in: range) { current, _, stop in
      if current as? NSObject == value {
        found = true
        stop.pointee = true
      }
    }
    return found
  }
}
