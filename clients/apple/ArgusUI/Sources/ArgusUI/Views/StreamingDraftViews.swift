import ArgusCore
import SwiftUI

/// The tail of what the agent is thinking, under the working verb, as a
/// terminal would scroll it: muted, two lines, newest words last.
public struct AgentThinkingTail: View {
  @Environment(HostStore.self) private var host
  let agentKey: String

  public init(agentKey: String) {
    self.agentKey = agentKey
  }

  public var body: some View {
    if let draft = host.draftsByAgent[agentKey], draft.kind == .thinking {
      ThinkingTailText(text: draft.text)
    }
  }
}

/// Thinking text shown as its last two lines; reserves both so the row never jumps as it fills.
public struct ThinkingTailText: View {
  @Environment(\.theme) private var theme
  let text: String

  public init(text: String) {
    self.text = text
  }

  public var body: some View {
    // Two empty lines size the box; the text sits on its floor, older lines scrolling off the top.
    Text(verbatim: " ")
      .lineLimit(2, reservesSpace: true)
      .hidden()
      .frame(maxWidth: .infinity, alignment: .leading)
      .overlay(alignment: .bottomLeading) {
        Text(Self.tail(text))
          .foregroundStyle(theme.textMuted)
          .fixedSize(horizontal: false, vertical: true)
      }
      .font(.scaled(size: 12).italic())
      .clipped()
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Thinking")
  }

  /// The last few hundred characters on one line, enough to fill two.
  public static func tail(_ text: String) -> String {
    let recent = text.suffix(320)
    return recent.split(whereSeparator: \.isNewline).joined(separator: " ")
      .trimmingCharacters(in: .whitespaces)
  }
}

/// The reply an agent is writing, drawn as its finished message will be.
/// Reads the draft itself, so a delta redraws this row and not the transcript.
public struct AgentDraftReply: View {
  @Environment(HostStore.self) private var host
  let agentKey: String
  /// Its height changed; the transcript keeps its foot in view.
  var onGrow: () -> Void

  public init(agentKey: String, onGrow: @escaping () -> Void = {}) {
    self.agentKey = agentKey
    self.onGrow = onGrow
  }

  public var body: some View {
    if let draft = host.draftsByAgent[agentKey], draft.kind == .text, !draft.text.isEmpty {
      MarkdownView(text: draft.text, baseSize: 15)
        .environment(\.codeCopySurface, .chat)
        .frame(maxWidth: .infinity, alignment: .leading)
        .onAppear(perform: onGrow)
        .onChange(of: draft.text.utf16.count) { onGrow() }
    }
  }
}
