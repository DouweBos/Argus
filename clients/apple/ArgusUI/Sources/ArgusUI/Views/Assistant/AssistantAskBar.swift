import ArgusCore
import SwiftUI

/// Home's line to the assistant on the phone: type, send, and its sheet opens with the answer.
public struct AssistantAskBar: View {
  @Environment(\.theme) private var theme
  @State private var text = ""
  let onAsk: (String) -> Void
  /// Opens the ongoing chat without a new question; nil hides the button.
  let onOpen: (() -> Void)?

  public init(onOpen: (() -> Void)? = nil, onAsk: @escaping (String) -> Void) {
    self.onOpen = onOpen
    self.onAsk = onAsk
  }

  public var body: some View {
    HStack(spacing: 10) {
      Image(systemName: Icon.assistant)
        .font(.scaled(size: 15, weight: .medium))
        .foregroundStyle(theme.accent)
      TextField("Ask Argus to change a setting", text: $text)
        .font(.scaled(size: 15))
        .submitLabel(.send)
        .onSubmit(ask)
      if !text.isEmpty {
        Button(action: ask) {
          Image(systemName: "arrow.up.circle.fill")
            .font(.scaled(size: 22))
            .foregroundStyle(theme.accent)
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel("Ask")
      } else if let onOpen {
        Button(action: onOpen) {
          Image(systemName: Icon.chat)
            .font(.scaled(size: 17))
            .foregroundStyle(theme.textSecondary)
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel("Open the assistant's chat")
      }
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 11)
    .background(theme.bgSecondary, in: .rect(cornerRadius: 12))
    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(theme.border))
  }

  private func ask() {
    let question = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !question.isEmpty else { return }
    text = ""
    onAsk(question)
  }
}
