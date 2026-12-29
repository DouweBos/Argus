import ArgusKit
import SwiftUI

/// The card for an agent's `request_secret`: a masked field whose value goes to
/// the host alone, never into the chat, and optional feedback that does.
public struct SecretRequestForm: View {
  @Environment(\.theme) private var theme
  let request: SecretRequest
  let onSubmit: (String) -> Void
  /// Nil declines; text is feedback for the agent.
  let onDecline: (String?) -> Void

  @State private var value = ""
  @State private var feedback = ""

  public init(
    request: SecretRequest, onSubmit: @escaping (String) -> Void,
    onDecline: @escaping (String?) -> Void
  ) {
    self.request = request
    self.onSubmit = onSubmit
    self.onDecline = onDecline
  }

  private var canSubmit: Bool { !value.isEmpty }
  private var trimmedFeedback: String { feedback.trimmingCharacters(in: .whitespacesAndNewlines) }

  public var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 6) {
        Image(systemName: Icon.lock)
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.textMuted)
        Text(request.label)
          .font(.scaled(size: 13, weight: .semibold))
          .foregroundStyle(theme.text)
      }
      if !request.reason.isEmpty {
        Text(request.reason)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.textSecondary)
      }
      ThemedTextField(
        placeholder: request.label, text: $value, mono: true, input: .code, secure: true,
        onSubmit: submit)
      MutedText("\(request.destination) It never appears in the chat.")
      ThemedTextField(placeholder: "Feedback to the agent (optional)", text: $feedback, multiline: true)
      HStack(spacing: 8) {
        Btn(label: "Send securely", small: true, fills: true, action: submit)
          .disabled(!canSubmit)
        // Decline turns into Send feedback once there is something to send, as on the plan card.
        if trimmedFeedback.isEmpty {
          Btn(label: "Decline", tone: .secondary, small: true, fills: true) { onDecline(nil) }
        } else {
          Btn(label: "Send feedback", tone: .secondary, small: true, fills: true, action: sendFeedback)
            .commandReturnShortcut()
        }
      }
    }
  }

  private func submit() {
    guard canSubmit else { return }
    let sent = value
    value = ""
    onSubmit(sent)
  }

  private func sendFeedback() {
    let sent = trimmedFeedback
    guard !sent.isEmpty else { return }
    // Only the feedback goes; a secret typed alongside it is dropped.
    value = ""
    feedback = ""
    onDecline(sent)
  }
}
