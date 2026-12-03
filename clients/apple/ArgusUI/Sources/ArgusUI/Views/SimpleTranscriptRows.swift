import ArgusCore
import SwiftUI

extension EnvironmentValues {
  /// Set: the transcript folds each turn's work into one friendly line, for an embedder's non-developer audience.
  @Entry public var transcriptSimple = false
}

/// A turn's work in a simple transcript: what the agent is at, or what it did, in one quiet line.
public struct TranscriptStepsRow: View {
  @Environment(\.theme) private var theme
  let working: Bool
  let labels: [String]

  public init(working: Bool, labels: [String]) {
    self.working = working
    self.labels = labels
  }

  public var body: some View {
    HStack(spacing: 8) {
      if working {
        ThinkingDots(size: 5, tint: theme.accent)
          .frame(width: 22)
      } else {
        Image(systemName: "checkmark")
          .font(.scaled(size: 10, weight: .bold))
          .foregroundStyle(theme.success)
          .frame(width: 22, height: 22)
          .background(theme.successSoft, in: Circle())
      }
      Text(labels.joined(separator: " · "))
        .font(.scaled(size: 14, weight: .medium))
        .foregroundStyle(working ? theme.textSecondary : theme.textMuted)
        .lineLimit(2)
    }
    .padding(.vertical, 2)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}

/// A call waiting on the user, asked in plain words. Questions, plans and secrets keep their own forms.
struct SimpleDecisionCard: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  let agentKey: String
  let call: RemoteToolCall
  let action: String

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if case .buttons = PendingForm.of(name: call.name, input: call.input) {
        Text("Can I go ahead and \(action)?")
          .font(.scaled(size: 15, weight: .semibold))
          .foregroundStyle(theme.text)
        HStack(spacing: 8) {
          Btn(label: "Go ahead", small: true, hugs: true) { respond("allow") }
          Btn(label: "Not now", tone: .secondary, small: true, hugs: true) { respond("deny") }
        }
      } else {
        PendingCallForm(agentKey: agentKey, call: call, showsTitle: false)
      }
    }
    .padding(14)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.accentSoft, in: RoundedRectangle(cornerRadius: theme.radius))
    .overlay(RoundedRectangle(cornerRadius: theme.radius).stroke(theme.accentBorder, lineWidth: 1))
  }

  private func respond(_ decision: String) {
    Task { await host.respond(agentId: agentKey, toolUseId: call.id, decision: decision, message: nil) }
  }
}
