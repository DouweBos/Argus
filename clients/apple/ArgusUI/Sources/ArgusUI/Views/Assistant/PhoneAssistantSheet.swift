#if os(iOS)
  import ArgusCore
  import SwiftUI

  /// The assistant's chat in a sheet: its transcript with change cards, and the composer.
  public struct PhoneAssistantSheet: View {
    @Environment(HostStore.self) private var host
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let onAffordance: ((ChatInputAffordance) -> Void)?

    public init(onAffordance: ((ChatInputAffordance) -> Void)? = nil) {
      self.onAffordance = onAffordance
    }

    public var body: some View {
      NavigationStack {
        Group {
          if let opened = host.assistant {
            VStack(spacing: 0) {
              AgentTranscriptView(agentKey: opened.agentId)
                .overlay {
                  if host.visibleMessages(for: opened.agentId).isEmpty { greeting.allowsHitTesting(false) }
                }
              ChatInputView(agentId: opened.agentId, sessionId: opened.sessionId, onAffordance: onAffordance)
            }
            .id(opened.agentId)
            .task(id: opened.agentId) {
              await host.loadTranscript(agentId: opened.agentId)
              await host.loadAgentStatus(agentId: opened.agentId)
            }
          } else {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
          }
        }
        .background(theme.bg)
        .navigationTitle("Argus Assistant")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Done") { dismiss() }
          }
          ToolbarItem(placement: .primaryAction) {
            Button {
              Task { await host.resetAssistant() }
            } label: {
              Label("New Chat", systemImage: "square.and.pencil")
            }
            .disabled(host.assistant == nil)
          }
        }
      }
      .task(id: host.connection == .ready) {
        guard host.connection == .ready, host.assistant == nil else { return }
        await host.openAssistant(surface: .panel)
      }
    }

    private var greeting: some View {
      VStack(spacing: 8) {
        Image(systemName: Icon.assistant)
          .font(.scaled(size: 28))
          .foregroundStyle(theme.accent)
        Text("Change a setting, ask how something works, or find a screen.")
          .font(.scaled(size: 15))
          .foregroundStyle(theme.textMuted)
          .multilineTextAlignment(.center)
      }
      .padding(32)
    }
  }
#endif
