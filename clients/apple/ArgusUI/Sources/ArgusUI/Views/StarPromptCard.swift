import ArgusCore
import ArgusKit
import SwiftUI

/// Above the composer once the host says it's due: asks once for a star on
/// GitHub. Its answer goes to the host, which clears it on every client.
public struct StarPromptBanner: View {
  @Environment(HostStore.self) private var host
  @Environment(\.openURL) private var openURL
  @State private var phase: StarPromptCard.Phase = .asking
  @State private var thanked = false

  public init() {}

  public var body: some View {
    if thanked {
      StarPromptCard(phase: .thanked, onStar: {}, onDismiss: { thanked = false })
        .task {
          try? await Task.sleep(for: .seconds(4))
          thanked = false
        }
    } else if host.starPromptDue, host.hasControl {
      StarPromptCard(phase: phase, onStar: star, onDismiss: dismiss)
        .task { await host.respondStarPrompt(.shown) }
    }
  }

  private func star() {
    phase = .starring
    Task {
      let response = await host.respondStarPrompt(.star)
      phase = .asking
      guard let response else { return }
      if response.outcome == .starred {
        thanked = true
      } else if response.outcome == .openedRepo, !response.opened, let url = URL(string: response.url) {
        openURL(url)
      }
    }
  }

  private func dismiss() {
    Task { await host.respondStarPrompt(.dismiss) }
  }
}

/// The star prompt's look, apart from the host, for the gallery.
public struct StarPromptCard: View {
  public enum Phase: Sendable { case asking, starring, thanked }

  let phase: Phase
  let onStar: () -> Void
  let onDismiss: () -> Void

  public init(phase: Phase, onStar: @escaping () -> Void, onDismiss: @escaping () -> Void) {
    self.phase = phase
    self.onStar = onStar
    self.onDismiss = onDismiss
  }

  public var body: some View {
    switch phase {
    case .asking, .starring:
      Banner(
        text: phase == .starring
          ? "Starring Argus on GitHub"
          : "A star on GitHub helps other developers find it.",
        tone: .accent, title: "Enjoying Argus?",
        actionLabel: phase == .starring ? nil : "Star on GitHub", actionTone: .primary,
        action: phase == .starring ? nil : onStar,
        onDismiss: phase == .starring ? nil : onDismiss, wraps: phase == .asking)
    case .thanked:
      Banner(text: "Thanks for the star.", tone: .success, onDismiss: onDismiss)
    }
  }
}
