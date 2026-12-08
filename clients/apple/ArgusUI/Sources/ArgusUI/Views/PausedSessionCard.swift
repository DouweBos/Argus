import ArgusCore
import SwiftUI

/// What a paused session's screen leads with: its folder is gone, everything is on the remote, and
/// Resume brings it back. Also shows a pause or resume under way, and why the last one failed.
public struct PausedSessionCard: View {
  @Environment(HostStore.self) private var host
  @Environment(\.theme) private var theme
  let session: RemoteSession

  public init(session: RemoteSession) {
    self.session = session
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let transition = session.pauseTransition {
        HStack(spacing: 8) {
          ProgressView().controlSize(.small)
          Text(transition == .pausing ? "Pausing: stopping its agents and removing its folder…" : "Resuming: checking out \(session.branch)…")
            .font(.callout)
            .foregroundStyle(theme.textMuted)
        }
      } else if session.isPaused {
        Banner(
          text: "Its folder was removed to free up space; everything in it is on the remote. Resume checks out \(session.branch) again and runs setup.",
          tone: .accent, title: "Paused",
          actionLabel: host.hasControl ? "Resume" : nil, actionTone: .primary,
          action: host.hasControl ? { Task { await host.resumeSession(session) } } : nil,
          wraps: true)
      }
      if let error = session.pauseError, session.pauseTransition == nil {
        Banner(text: error, tone: .danger, wraps: true)
      }
    }
  }

  /// Worth drawing: paused, moving, or carrying a failed attempt.
  public static func shows(_ session: RemoteSession) -> Bool {
    session.isPaused || session.pauseTransition != nil || session.pauseError != nil
  }
}

extension View {
  /// The reasons the last Pause was refused, one per line, until dismissed.
  public func pauseRefusalAlert(_ host: HostStore) -> some View {
    alert(
      host.pauseRefusal.map { "Can't pause \($0.sessionName)" } ?? "",
      isPresented: Binding(get: { host.pauseRefusal != nil }, set: { if !$0 { host.clearPauseRefusal() } })
    ) {
      Button("OK") { host.clearPauseRefusal() }
    } message: {
      Text(PauseRefusalText.message(host.pauseRefusal))
    }
  }
}

/// The alert's text: every reason, then what pausing needs.
public enum PauseRefusalText {
  public static func message(_ notice: PauseRefusalNotice?) -> String {
    guard let notice else { return "" }
    let reasons = notice.messages.map { "• \($0)" }.joined(separator: "\n")
    return "\(reasons)\n\nA session pauses once everything in it is committed and pushed and nothing is running in it."
  }
}
