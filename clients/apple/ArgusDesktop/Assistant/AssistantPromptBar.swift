import ArgusCore
import ArgusUI
import SwiftUI

/// Home's line to the assistant: type, press Return, and the panel opens with the answer.
struct AssistantPromptBar: View {
  @Environment(DesktopModel.self) private var model
  @Environment(\.theme) private var theme
  @State private var text = ""
  @FocusState private var focused: Bool

  private var shortcut: String? {
    AppPreferences.shared.shortcutKeymap.chord(for: ShortcutCommand.assistant.id)?.display
  }

  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: Icon.assistant)
        .font(.scaled(size: 14, weight: .medium))
        .foregroundStyle(theme.accent)
      TextField("Ask Argus to change a setting or find something", text: $text)
        .textFieldStyle(.plain)
        .font(.scaled(size: 14))
        .focused($focused)
        .onSubmit(submit)
      if let shortcut, text.isEmpty {
        KeyHint(shortcut)
      } else if !text.isEmpty {
        IconBtn(systemName: "arrow.up.circle.fill", label: "Ask", size: 16, action: submit)
      }
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 10)
    .background(theme.bgSecondary, in: .rect(cornerRadius: 10))
    .overlay(
      RoundedRectangle(cornerRadius: 10).strokeBorder(focused ? theme.accentBorder : theme.border))
    .contentShape(.rect(cornerRadius: 10))
    .onTapGesture { focused = true }
  }

  private func submit() {
    let ask = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !ask.isEmpty else { return }
    text = ""
    model.askAssistant(ask, via: .home)
  }
}
