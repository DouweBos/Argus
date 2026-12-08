import ArgusCore
import ArgusUI
import SwiftUI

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
