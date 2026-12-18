import ArgusCore
import SwiftUI

/// A muted note from the host or an embedder ("Continuing at 14:00"): drawn
/// like the other dividers, never as the agent's reply.
public struct NoteDivider: View {
  @Environment(\.openEntityLink) private var openEntityLink
  let note: RemoteMessageNote
  let label: String

  public init(note: RemoteMessageNote, label: String) {
    self.note = note
    self.label = label
  }

  public var body: some View {
    if let link = destination, let openEntityLink {
      // "Sent to @ci-fixer": the note opens where it points.
      Button { openEntityLink(link) } label: { MutedDivider(icon: icon, label: label) }
        .buttonStyle(.argusPlain)
    } else {
      MutedDivider(icon: icon, label: label)
    }
  }

  private var destination: EntityLink? {
    note.route.flatMap { URL(string: "argus:/" + $0) }.flatMap(EntityLink.init(url:))
  }

  private var icon: String {
    switch note.kind {
    case .limit: Icon.usage
    case .account: Icon.person
    default: Icon.details
    }
  }
}

/// A rule, an icon and a muted label. A long label wraps, centred, with the
/// rules shrinking to a stub beside its first line.
struct MutedDivider: View {
  @Environment(\.theme) private var theme
  let icon: String
  let label: String

  private let font = Font.scaled(size: 12, weight: .medium)

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      rule
      Label {
        Text(label)
          .multilineTextAlignment(.center)
          .fixedSize(horizontal: false, vertical: true)
      } icon: {
        Image(systemName: icon)
      }
      .font(font)
      .foregroundStyle(theme.textMuted)
      .layoutPriority(1)
      rule
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }

  /// A blank line of the label's font carries the rule, so it centres on the
  /// label's first line however the text scales.
  private var rule: some View {
    Text(verbatim: " ")
      .font(font)
      .foregroundStyle(.clear)
      .frame(minWidth: 16, maxWidth: .infinity)
      .overlay { Rectangle().fill(theme.border).frame(height: 1) }
      .accessibilityHidden(true)
  }
}
