import ArgusCore
import ArgusKit
import SwiftUI

/// One teammate on `/teammates`: who it is, whether it's busy, what it last
/// said and when it runs next. The caller makes it a button and adds its menu.
public struct TeammateCard: View {
  @Environment(\.theme) private var theme
  let summary: ArgusProtocol.TeammateSummary
  let footer: String
  @State private var hovering = false

  public init(summary: ArgusProtocol.TeammateSummary, footer: String) {
    self.summary = summary
    self.footer = footer
  }

  public var body: some View {
    let teammate = summary.teammate
    VStack(alignment: .leading, spacing: 10) {
      identity
      if !teammate.tagline.isEmpty {
        Text(teammate.tagline)
          .font(.scaled(.subheadline)).foregroundStyle(theme.textMuted).lineLimit(1)
      }
      LastMessageLine(message: TeammatesOverview.lastMessage(summary))
      Spacer(minLength: 0)
      VStack(spacing: 8) {
        Rectangle().fill(theme.borderSubtle).frame(height: 1)
        HStack(spacing: 8) {
          Text(footer).font(.scaled(.footnote)).foregroundStyle(theme.textSecondary).lineLimit(1)
          Spacer(minLength: 0)
          if summary.hasUnreadReport {
            StatusDot(tone: .accent, accessibilityLabel: "New report")
          }
        }
      }
    }
    .padding(14)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .teammateSurface(highlighted: hovering)
    .contentShape(.rect)
    #if os(macOS)
      .onHover { hovering = $0 }
    #endif
  }

  private var identity: some View {
    let teammate = summary.teammate
    let working = summary.working == true
    return HStack(spacing: 12) {
      TeammateAvatar(teammate: teammate, size: 48)
        .opacity(teammate.enabled ? 1 : 0.5)
        .overlay(alignment: .bottomTrailing) {
          if working {
            StatusDot(tone: .accent, pulse: true)
              .padding(3)
              .background(Circle().fill(theme.surface))
          }
        }
      VStack(alignment: .leading, spacing: 2) {
        Text(teammate.name).font(.scaled(.body)).fontWeight(.semibold).foregroundStyle(theme.text).lineLimit(1)
        Text("@\(teammate.handle)").font(.scaled(.caption)).foregroundStyle(theme.textSecondary).lineLimit(1)
      }
      Spacer(minLength: 6)
      if working {
        TeammateStatusChip(label: "Working", tone: .accent, pulse: true)
      } else if !teammate.enabled {
        TeammateStatusChip(label: "Paused", tone: .muted)
      }
    }
  }
}

/// Working (accent, pulsing) or Paused (muted) on a card's trailing edge.
struct TeammateStatusChip: View {
  @Environment(\.theme) private var theme
  let label: String
  let tone: Tone
  var pulse = false

  var body: some View {
    HStack(spacing: 5) {
      if pulse { StatusDot(tone: tone, pulse: true) }
      Text(label).font(.scaled(size: 11, weight: .medium))
    }
    .foregroundStyle(tone == .muted ? theme.textSecondary : tone.color(theme))
    .padding(.horizontal, 8)
    .padding(.vertical, 3)
    .background(tone.soft(theme), in: .capsule)
    .fixedSize()
  }
}

/// A card's last message, in whichever state the teammate is in.
struct LastMessageLine: View {
  @Environment(\.theme) private var theme
  let message: TeammatesOverview.LastMessage

  var body: some View {
    switch message {
    case .working(let duty):
      Text("Working on \(duty)")
        .font(.scaled(.subheadline)).foregroundStyle(theme.accent).lineLimit(2)
    case .failed(let reason):
      Label {
        Text("Couldn't finish: \(reason)").lineLimit(2)
      } icon: {
        Image(systemName: "exclamationmark.triangle.fill").font(.scaled(.caption))
      }
      .font(.scaled(.subheadline)).foregroundStyle(theme.warning)
    case .thread(let title, let surface, let at):
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        if let icon = surface?.icon {
          Image(systemName: icon)
            .font(.scaled(.caption)).foregroundStyle(theme.textSecondary)
            .accessibilityLabel(surface?.label ?? "")
        }
        Text(title).font(.scaled(.subheadline)).foregroundStyle(theme.text).lineLimit(2)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(Labels.timeAgo(at)).font(.scaled(.footnote)).foregroundStyle(theme.textSecondary).fixedSize()
      }
    case .noConversations:
      Text("No conversations yet").font(.scaled(.subheadline)).foregroundStyle(theme.textMuted)
    case .hidden:
      EmptyView()
    }
  }
}

extension View {
  /// The teammates page's boxes: `surface` with a hairline, a stronger one on hover.
  func teammateSurface(highlighted: Bool = false) -> some View {
    modifier(TeammateSurface(highlighted: highlighted))
  }
}

private struct TeammateSurface: ViewModifier {
  @Environment(\.theme) private var theme
  let highlighted: Bool

  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: theme.radius, style: .continuous)
    #if os(iOS)
      let width: CGFloat = 0.5
    #else
      let width: CGFloat = 1
    #endif
    content
      .background(theme.surface, in: shape)
      .overlay(shape.strokeBorder(highlighted ? theme.borderStrong : theme.border, lineWidth: width))
  }
}
