import AppKit
import ArgusCore
import ArgusSyntax
import ArgusUI
import SwiftUI

/// Fonts, colours and attribute keys for transcript text. Colours are dynamic
/// `NSColor`s, so a rendered string stays right across a theme switch and the
/// render cache needn't key on appearance.
enum TranscriptStyle {
  static let bodySize: CGFloat = 13
  static let codeSize: CGFloat = 12

  static var body: NSFont { .systemFont(ofSize: TextScale.shared(bodySize)) }
  static var code: NSFont { .monospacedSystemFont(ofSize: TextScale.shared(codeSize), weight: .regular) }

  static let text = NSColor.labelColor
  static let secondary = NSColor.secondaryLabelColor
  static let muted = NSColor.tertiaryLabelColor
  static let codeBackground = NSColor.quaternarySystemFill
  static let inlineCodeBackground = NSColor.quaternarySystemFill
  static let pillBackground = NSColor.quaternarySystemFill
  static let pillBorder = NSColor.separatorColor
  static let rule = NSColor.separatorColor
  static let error = dynamic(light: Theme.light.error, dark: Theme.dark.error)

  static let accent = themed { accent, _, _ in accent }
  /// Links underline softly and in full on hover, as on the desktop.
  static let linkUnderline = themed { accent, _, _ in accent.opacity(0.45) }

  /// A fenced block: a scrim under the text and a hairline round it, as on the desktop.
  static let codeBlockBackground = dynamic(light: Theme.light.mediaBg.opacity(0.045), dark: Theme.dark.mediaBg.opacity(0.32))
  static let codeBlockBorder = NSColor.separatorColor
  /// A code block's copy button, opaque over the code.
  static let codeCopyBackground = dynamic(light: Theme.light.bgSecondary, dark: Theme.dark.bgSecondary)
  /// Fenced code's colours, the shared syntax palette per appearance.
  static let syntax: [SyntaxCapture: NSColor] = Dictionary(
    uniqueKeysWithValues: SyntaxCapture.allCases.map {
      ($0, dynamic(light: SyntaxPalette.light.color($0), dark: SyntaxPalette.dark.color($0)))
    })
  static let inserted = dynamic(light: Theme.light.success, dark: Theme.dark.success)
  static let matchBackground = themed { accent, scheme, muted in
    accent.opacity(muted ? 0.16 : scheme == .light ? 0.22 : 0.25)
  }
  /// Strong enough to find at a glance, light enough to keep the text readable;
  /// a monochrome accent under same-coloured text has to stay fainter.
  static let currentMatchBackground = themed { accent, scheme, muted in
    accent.opacity(muted ? 0.4 : scheme == .light ? 0.6 : 0.65)
  }

  /// A pill's octicon in its state's hue, as ArgusUI's pill tints it.
  static func pillTint(_ tint: EntityPillGlyph.Tint) -> NSColor {
    dynamic(light: tint.color(in: Theme.light), dark: tint.color(in: Theme.dark))
  }

  /// The picked colour theme's accent, resolved at draw time.
  private static func themed(_ make: @escaping @Sendable (Color, ColorScheme, Bool) -> Color) -> NSColor {
    NSColor(name: nil) { appearance in
      let scheme: ColorScheme = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? .dark : .light
      let colorTheme = ColorTheme.sanitize(UserDefaults.standard.string(forKey: AppPreferences.colorThemeKey))
      return NSColor(make(colorTheme.accent(for: scheme), scheme, colorTheme == .muted))
    }
  }

  private static func dynamic(light: Color, dark: Color) -> NSColor {
    let light = NSColor(light)
    let dark = NSColor(dark)
    return NSColor(name: nil) { appearance in
      appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light
    }
  }

  static func paragraph(
    spacing: CGFloat = 8, indent: CGFloat = 0, tabStops: [CGFloat] = [], lineHeight: CGFloat = 1.2,
    firstLineIndent: CGFloat = 0
  ) -> NSParagraphStyle {
    let style = NSMutableParagraphStyle()
    style.paragraphSpacing = spacing
    style.headIndent = indent
    style.firstLineHeadIndent = tabStops.isEmpty ? indent : firstLineIndent
    // Prose gets room between lines; tool output stays dense.
    style.lineHeightMultiple = lineHeight
    if !tabStops.isEmpty {
      style.tabStops = tabStops.map { NSTextTab(textAlignment: .left, location: $0) }
      style.defaultTabInterval = 0
    }
    return style
  }
}

extension NSAttributedString.Key {
  /// A paragraph drawn as a block — a code fence, quote, table or rule.
  static let transcriptBlock = NSAttributedString.Key("argus.transcriptBlock")
  /// An `argus://` link drawn as a pill: not `.link`, so it skips the underline links get.
  static let transcriptEntityLink = NSAttributedString.Key("argus.transcriptEntityLink")
}

/// What a block paragraph draws behind its text.
enum TranscriptBlock: Int {
  case code
  case quote
  case rule
}
