import ArgusCore
import SwiftUI

extension EnvironmentValues {
  /// Starts a fresh agent in a stopped one's place; set by each app's screen.
  @Entry public var startNewAgent: StartNewAgentAction?
}

public struct StartNewAgentAction {
  let handler: @MainActor (_ stoppedAgentId: String) async -> Void

  public init(_ handler: @escaping @MainActor (_ stoppedAgentId: String) async -> Void) {
    self.handler = handler
  }

  @MainActor public func callAsFunction(_ stoppedAgentId: String) async { await handler(stoppedAgentId) }
}

/// Above the composer of an agent that stopped: why, and Resume, or Start New
/// Agent when its conversation never started.
struct StoppedAgentCard: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.startNewAgent) private var startNewAgent
  let composer: ComposerModel
  let notice: StoppedAgentNotice
  @State private var startingNew = false

  var body: some View {
    HStack(alignment: .top, spacing: 10) {
      Image(systemName: notice.isDiskFull ? Icon.drive : Icon.warning)
        .font(.scaled(size: 15, weight: .semibold))
        .foregroundStyle(theme.warning)
        .frame(width: 20)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 3) {
        Text(notice.title)
          .font(.scaled(size: 13, weight: .semibold))
          .foregroundStyle(theme.text)
        if let detail = notice.detail {
          Text(detail)
            .font(.scaled(size: 12))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(4)
        }
        if let error = composer.resumeError {
          Text(error)
            .font(.scaled(size: 12))
            .foregroundStyle(theme.error)
            .padding(.top, 2)
        }
        #if os(iOS)
          // Under the text: beside it, a phone's width leaves the detail a word a line.
          action.padding(.top, 8)
        #endif
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      #if os(macOS)
        action
      #endif
    }
    .padding(12)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Tone.warning.soft(theme))
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(
      RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.warning.opacity(0.35), lineWidth: 1))
  }

  @ViewBuilder private var action: some View {
    if !host.hasControl {
      EmptyView()
    } else if notice.canResume {
      Btn(
        label: composer.resuming ? "Resuming" : "Resume", small: true, icon: Icon.refresh, hugs: true,
        busy: composer.resuming
      ) {
        Task { await composer.resume(via: .button) }
      }
      .disabled(composer.resuming)
    } else if let startNewAgent {
      Btn(
        label: startingNew ? "Starting" : "Start New Agent", small: true, icon: Icon.plus, hugs: true,
        busy: startingNew
      ) {
        startingNew = true
        Task {
          await startNewAgent(composer.agentId)
          startingNew = false
        }
      }
      .disabled(startingNew)
    }
  }
}
