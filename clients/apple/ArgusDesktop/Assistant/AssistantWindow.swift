import ArgusCore
import ArgusUI
import SwiftUI

/// The floating panel ⌃⌘A, Home's prompt bar and Help → Argus Assistant open.
struct AssistantWindow: View {
  @Environment(DesktopModel.self) private var model
  @Environment(\.dismissWindow) private var dismissWindow
  // Its own window, so its own image viewer: the transcript's cards open it.
  @State private var imageViewer = ImageViewerState()

  var body: some View {
    AssistantChat(surface: .panel)
      .overlay { ImageViewerPanel() }
      .environment(imageViewer)
      .navigationTitle("Argus Assistant")
      .toolbar {
        ToolbarItem(placement: .primaryAction) { AssistantNewChatButton() }
        ToolbarItem(placement: .primaryAction) {
          Button {
            model.openSceneWindow?("main")
            model.navigate(.assistant)
            // Moves the chat rather than showing it twice.
            dismissWindow(id: assistantWindowId)
          } label: {
            Label("Open in Window", systemImage: "arrow.up.left.and.arrow.down.right")
          }
          .help("Show the chat in the main window")
        }
      }
      .frame(minWidth: 340, minHeight: 420)
  }
}

/// `/assistant`: the same chat, full window.
struct AssistantScreen: View {
  var body: some View {
    AssistantChat(surface: .panel)
      .navigationTitle("Argus Assistant")
      .toolbar { ToolbarItem(placement: .primaryAction) { AssistantNewChatButton() } }
  }
}
