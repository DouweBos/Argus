#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The Argus assistant: its floating panel and Home's prompt bar. The same ids
  /// and fixtures as the iOS gallery's `AssistantStories`.
  enum AssistantStories {
    static var all: [GalleryStory] {
      [
        GalleryStory(
          "assistant/chat", size: CGSize(width: 420, height: 640), fixtures: GalleryFixtures.assistantChatFixtures,
          setup: open
        ) { AssistantChat(surface: .panel).environment(viewer) },
        GalleryStory(
          "assistant/empty", size: CGSize(width: 420, height: 640),
          fixtures: GalleryFixtures.assistantChatFixtures.merging(GalleryFixtures.transcript(.empty)) { _, empty in empty },
          setup: open
        ) { AssistantChat(surface: .panel).environment(viewer) },
        GalleryStory("assistant/failed", size: CGSize(width: 420, height: 640)) {
          AssistantOpenFailed(message: GalleryFixtures.assistantOpenFailure) {}
        },
        GalleryStory("assistant/prompt-bar", size: CGSize(width: 720, height: 80)) {
          AssistantPromptBar().padding(16)
        },
      ]
    }

    /// The window's viewer, as `AssistantWindow` provides it.
    @MainActor private static let viewer = ImageViewerState()

    private static func open(_ stage: GalleryStage) async {
      await stage.host.openAssistant(surface: .panel)
      await stage.host.loadTranscript(agentId: GalleryFixtures.transcriptAgent)
    }
  }
#endif
