import ArgusCore
import SwiftUI

/// A bell with a slash beside a session's or project's name: it sends no notifications.
public struct MutedGlyph: View {
  @Environment(\.theme) private var theme
  let font: Font

  public init(font: Font = .scaled(size: 10, weight: .medium)) {
    self.font = font
  }

  public var body: some View {
    Image(systemName: Icon.mute)
      .font(font)
      .foregroundStyle(theme.textMuted)
      .help("Notifications muted")
      .accessibilityLabel("Notifications muted")
  }
}

/// Mute Notifications / Unmute Notifications in a project's menu; absent on older computers.
public struct ProjectMuteButton: View {
  @Environment(HostStore.self) private var host
  let project: RemoteProject

  public init(project: RemoteProject) {
    self.project = project
  }

  public var body: some View {
    if host.hasControl, let muted = project.notificationsMuted {
      Button(muted ? "Unmute Notifications" : "Mute Notifications", systemImage: muted ? Icon.unmute : Icon.mute) {
        Task { await host.setProjectMuted(repoRoot: project.repoRoot, muted: !muted) }
      }
    }
  }
}
