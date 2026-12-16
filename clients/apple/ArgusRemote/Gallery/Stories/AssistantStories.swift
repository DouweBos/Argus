#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// The Argus assistant's sheet and Home's prompt bar, the Mac's ids and fixtures.
  enum AssistantStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("assistant/chat", fixtures: GalleryFixtures.assistantChatFixtures, setup: open) {
          PhoneAssistantSheet()
        },
        GalleryStory(
          "assistant/empty",
          fixtures: GalleryFixtures.assistantChatFixtures.merging(GalleryFixtures.transcript(.empty)) { _, empty in empty },
          setup: open
        ) { PhoneAssistantSheet() },
        GalleryStory("assistant/failed") {
          AssistantOpenFailed(message: GalleryFixtures.assistantOpenFailure) {}
        },
        GalleryStory("assistant/prompt-bar", screen: false, chrome: false) {
          AssistantAskBar(onOpen: {}) { _ in }.padding(16)
        },
      ]
    }

    private static func open(_ stage: GalleryStage) async {
      await stage.host.openAssistant(surface: .home)
      await stage.host.loadTranscript(agentId: GalleryFixtures.transcriptAgent)
    }
  }
#endif
