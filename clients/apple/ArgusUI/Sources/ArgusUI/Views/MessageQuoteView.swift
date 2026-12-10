import ArgusCore
import SwiftUI

/// The earlier message a reply quotes: a bar, whose words, and a line or two of them.
/// Above a sent bubble, and in the composer's chip before sending.
public struct MessageQuoteView: View {
  @Environment(\.theme) private var theme
  let quote: RemoteMessageQuote
  var lines = 2

  public init(quote: RemoteMessageQuote, lines: Int = 2) {
    self.quote = quote
    self.lines = lines
  }

  public var body: some View {
    HStack(alignment: .top, spacing: 8) {
      Capsule().fill(theme.accent).frame(width: 3)
      VStack(alignment: .leading, spacing: 2) {
        Text(ComposerModel.quoteAuthor(quote))
          .font(.scaled(size: 11, weight: .semibold))
          .foregroundStyle(theme.textMuted)
        Text(Self.excerpt(quote.text))
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(lines)
          .truncationMode(.tail)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .combine)
    .accessibilityLabel("Replying to \(ComposerModel.quoteAuthor(quote)): \(quote.text)")
  }

  /// Blank lines and markdown markers would waste the two lines on nothing.
  static func excerpt(_ text: String) -> String {
    text.split(whereSeparator: \.isNewline)
      .map { $0.trimmingCharacters(in: .whitespaces) }
      .filter { !$0.isEmpty && !$0.hasPrefix("```") }
      .joined(separator: " ")
      .replacingOccurrences(of: "**", with: "")
      .replacingOccurrences(of: "`", with: "")
  }
}

/// The composer's pending reply: the quote and an × that drops it (Esc does too).
public struct ComposerQuoteChip: View {
  @Environment(\.theme) private var theme
  let quote: RemoteMessageQuote
  let dismiss: () -> Void

  public init(quote: RemoteMessageQuote, dismiss: @escaping () -> Void) {
    self.quote = quote
    self.dismiss = dismiss
  }

  public var body: some View {
    HStack(alignment: .center, spacing: 6) {
      MessageQuoteView(quote: quote)
      IconBtn(systemName: Icon.close, label: "Stop replying", size: 11, action: dismiss)
        .help("Stop replying (Esc)")
    }
    .padding(.vertical, 6)
    .padding(.leading, 8)
    .padding(.trailing, 4)
    .background(theme.bgSecondary, in: RoundedRectangle(cornerRadius: theme.radiusSmall))
  }
}
