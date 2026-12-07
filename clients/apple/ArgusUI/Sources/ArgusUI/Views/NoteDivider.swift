import ArgusCore
import SwiftUI

/// A muted note from the host or an embedder ("Continuing at 14:00"): drawn
/// like the other dividers, never as the agent's reply.
public struct NoteDivider: View {
  @Environment(\.theme) private var theme
  let note: RemoteMessageNote
  let label: String

  public init(note: RemoteMessageNote, label: String) {
    self.note = note
    self.label = label
  }

  public var body: some View {
    HStack(spacing: 10) {
      rule
      Label {
        Text(label)
      } icon: {
        Image(systemName: icon)
      }
      .font(.scaled(size: 12, weight: .medium))
      .foregroundStyle(theme.textMuted)
      .lineLimit(1)
      .layoutPriority(1)
      rule
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }

  private var icon: String {
    switch note.kind {
    case .limit: Icon.usage
    case .account: Icon.person
    default: Icon.details
    }
  }

  private var rule: some View {
    Rectangle().fill(theme.border).frame(height: 1).frame(maxWidth: .infinity)
  }
}
