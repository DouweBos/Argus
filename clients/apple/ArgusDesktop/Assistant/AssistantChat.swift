import ArgusCore
import ArgusUI
import SwiftUI

/// The assistant's chat: its transcript, change cards inline, and the input.
/// The panel and `/assistant` both show this one chat.
struct AssistantChat: View {
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  let surface: ArgusProtocol.AssistantSurface

  var body: some View {
    Group {
      if let opened = store.assistant {
        AssistantConversation(agentId: opened.agentId, sessionId: opened.sessionId)
          .id(opened.agentId)
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .background(theme.bg)
    .task(id: store.connection == .ready) {
      guard store.connection == .ready, store.assistant == nil else { return }
      await store.openAssistant(surface: surface)
    }
  }
}

private struct AssistantConversation: View {
  @Environment(HostStore.self) private var store
  let agentId: String
  let sessionId: String
  /// Where frames annotated in this window's video viewer reach the composer.
  @State private var drops = ComposerDropInbox()

  private var isEmpty: Bool {
    store.visibleMessages(for: agentId).isEmpty && (store.queuedByAgent[agentId] ?? []).isEmpty
      && store.transcriptErrorByAgent[agentId] == nil
  }

  var body: some View {
    VStack(spacing: 0) {
      TranscriptView(agentKey: agentId, sessionId: sessionId, showsEmptyState: false, senderName: "Assistant")
        .overlay {
          if isEmpty { AssistantGreeting().allowsHitTesting(false) }
        }
      ChatInputView(agentId: agentId, sessionId: sessionId) { affordance in
        MacTelemetry.capture(input: affordance)
      }
    }
    .environment(\.composerDropInbox, drops)
    .receivesPickedElements(sessionId: sessionId, into: drops)
    .task {
      await store.watchAgent(agentId, on: true)
      await store.loadTranscript(agentId: agentId)
      await store.loadCapabilities(agentId: agentId)
      if store.statusByAgent[agentId] == nil { await store.loadAgentStatus(agentId: agentId) }
    }
    .onDisappear { Task { await store.watchAgent(agentId, on: false) } }
  }
}

/// What the assistant is for, until the first message.
struct AssistantGreeting: View {
  @Environment(\.theme) private var theme

  var body: some View {
    VStack(spacing: 10) {
      Image(systemName: Icon.assistant)
        .font(.scaled(size: 28, weight: .regular))
        .foregroundStyle(theme.accent)
      Text("Argus Assistant")
        .font(.scaled(size: 17, weight: .semibold))
        .foregroundStyle(theme.text)
      Text("Change a setting, ask how something works, or find a screen.")
        .font(.scaled(size: 13))
        .foregroundStyle(theme.textMuted)
        .multilineTextAlignment(.center)
      VStack(alignment: .leading, spacing: 4) {
        ForEach(AssistantGreeting.examples, id: \.self) { example in
          Text(example).font(.scaled(size: 12)).foregroundStyle(theme.textMuted)
        }
      }
      .padding(.top, 6)
    }
    .padding(24)
    .frame(maxWidth: 360)
  }

  static let examples = [
    "“Switch to the light theme”",
    "“Make the editor font 14”",
    "“Where do I turn off finished banners?”",
  ]
}

/// The New Chat control both the panel and `/assistant` put in their toolbar.
struct AssistantNewChatButton: View {
  @Environment(HostStore.self) private var store

  var body: some View {
    Button {
      Task { await store.resetAssistant() }
    } label: {
      Label("New Chat", systemImage: "square.and.pencil")
    }
    .help("Start a fresh chat with the assistant")
    .disabled(store.assistant == nil)
  }
}
