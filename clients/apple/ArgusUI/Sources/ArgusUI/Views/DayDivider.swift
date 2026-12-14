import SwiftUI

/// Before the first message of a calendar day: a hairline with the day in the
/// middle, the same look as an automation's "finished" divider.
public struct DayDivider: View {
  @Environment(\.theme) private var theme
  let label: String

  public init(label: String) {
    self.label = label
  }

  public var body: some View {
    HStack(spacing: 10) {
      rule
      Text(label)
        .font(DayDivider.font)
        .foregroundStyle(theme.textMuted)
        .lineLimit(1)
        .layoutPriority(1)
      rule
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.isHeader)
  }

  static let font = Font.scaled(size: 12, weight: .medium)

  private var rule: some View {
    Rectangle().fill(theme.border).frame(height: 1).frame(maxWidth: .infinity)
  }
}

/// The day being scrolled through, pinned to the top of the transcript: the
/// divider's label on its own, over whatever scrolls beneath it.
public struct StickyDayLabel: View {
  @Environment(\.theme) private var theme
  let label: String

  public init(label: String) {
    self.label = label
  }

  public var body: some View {
    Text(label)
      .font(DayDivider.font)
      .foregroundStyle(theme.textMuted)
      .lineLimit(1)
      .padding(.horizontal, 12)
      .padding(.vertical, 4)
      .background(Capsule().fill(theme.bg))
      .overlay(Capsule().strokeBorder(theme.border, lineWidth: 1))
      .accessibilityHidden(true)
  }
}
