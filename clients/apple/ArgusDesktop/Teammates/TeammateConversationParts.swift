import ArgusCore
import ArgusUI
import SwiftUI

/// One thread in a teammate's thread list: what it's about, where it
/// started and when it last had a message, like a message list.
struct TeammateThreadRow: View {
  @Environment(\.theme) private var theme
  let thread: ArgusProtocol.TeammateThread
  let selected: Bool
  let action: () -> Void
  @State private var hovering = false

  var body: some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 3) {
        Text(thread.title.isEmpty ? "New conversation" : thread.title)
          .font(.scaled(size: 13))
          .foregroundStyle(selected ? theme.text : theme.text.opacity(0.85))
          .lineLimit(2)
          .multilineTextAlignment(.leading)
        HStack(spacing: 4) {
          if thread.failure != nil {
            Image(systemName: Icon.warning).font(.scaled(size: 10)).foregroundStyle(theme.error)
              .accessibilityLabel("Stopped")
          } else if let icon = thread.surface.icon {
            Image(systemName: icon).font(.scaled(size: 10))
          }
          Text(meta).lineLimit(1)
        }
        .font(.scaled(.caption))
        .foregroundStyle(theme.textSecondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 10).padding(.vertical, 7)
      .background {
        if selected || hovering {
          RoundedRectangle(cornerRadius: 8).fill(selected ? theme.selection : theme.bgHover.opacity(0.6))
        }
      }
      .contentShape(.rect(cornerRadius: 8))
    }
    .buttonStyle(.argusPlain)
    .onHover { hovering = $0 }
    .accessibilityAddTraits(selected ? .isSelected : [])
  }

  private var meta: String {
    "\(thread.surface.label ?? "Earlier chat") · \(Labels.timeAgo(thread.lastActiveAt))"
  }
}

/// Above a chat that started fresh: the earlier one is a click away.
struct TeammateEarlierChatBar: View {
  @Environment(\.theme) private var theme
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 6) {
        Image(systemName: "clock.arrow.circlepath")
        Text("Picked up from memory. Show the earlier chat")
      }
      .font(.scaled(.caption))
      .foregroundStyle(theme.textSecondary)
      .frame(maxWidth: .infinity)
      .padding(.vertical, 6)
      .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
  }
}

/// What an empty conversation shows instead of "Nothing yet": the teammate
/// itself, saying hello.
struct TeammateGreeting: View {
  @Environment(\.theme) private var theme
  let teammate: TeammatesStore.Teammate

  var body: some View {
    VStack(spacing: 10) {
      TeammateAvatar(teammate: teammate, size: 64)
      VStack(spacing: 2) {
        Text(teammate.name).font(.scaled(.title3)).fontWeight(.semibold)
        Text("@\(teammate.handle)").font(.scaled(.callout)).foregroundStyle(.secondary)
      }
      if !teammate.tagline.isEmpty {
        Text(teammate.tagline).font(.scaled(.callout)).foregroundStyle(theme.textSecondary)
      }
      Text(
        teammate.enabled
          ? "Ask anything. It remembers what its duties found and what you told it before."
          : "Paused, so its duties won't run — but you can still talk to it."
      )
      .font(.scaled(.footnote))
      .foregroundStyle(.secondary)
      .multilineTextAlignment(.center)
      .frame(maxWidth: 320)
      .padding(.top, 4)
    }
    .padding(24)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}
