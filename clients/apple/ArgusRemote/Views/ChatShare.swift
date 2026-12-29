import ArgusUI
import SwiftUI
import UIKit

/// A chat to share: an open tab by agent id, a saved chat by repo root and history id.
enum ChatShareTarget: Hashable {
  case agent(String)
  case saved(repoRoot: String, historyId: String)
}

extension View {
  /// Setting `target` fetches the chat as Markdown and opens the share sheet with it as a `.md` file.
  func chatSharing(_ target: Binding<ChatShareTarget?>) -> some View {
    modifier(ChatSharing(target: target))
  }
}

private struct ChatSharing: ViewModifier {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Binding var target: ChatShareTarget?
  @State private var file: SharedChatFile?
  @State private var error: String?

  func body(content: Content) -> some View {
    content
      .overlay {
        if target != nil {
          ProgressView("Preparing chat")
            .padding(theme.space * 2)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: theme.radius))
        }
      }
      .task(id: target) {
        guard let target else { return }
        await share(target)
        self.target = nil
      }
      .sheet(item: $file) { file in
        ActivitySheet(url: file.url).presentationDetents([.medium, .large]).ignoresSafeArea()
      }
      .alert("Couldn't share the chat", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
        Button("OK", role: .cancel) { error = nil }
      } message: {
        Text(error ?? "")
      }
  }

  private func share(_ target: ChatShareTarget) async {
    do {
      let chat =
        switch target {
        case .agent(let id): try await host.exportChat(agentId: id, format: .markdown)
        case .saved(let root, let historyId): try await host.exportChat(repoRoot: root, historyId: historyId, format: .markdown)
        }
      // Own folder per share so the file keeps the chat's name without clashing.
      let folder = FileManager.default.temporaryDirectory
        .appendingPathComponent("chat-share/\(UUID().uuidString)", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let url = folder.appendingPathComponent(chat.fileName)
      try chat.content.write(to: url, atomically: true, encoding: .utf8)
      file = SharedChatFile(url: url)
    } catch is CancellationError {
    } catch {
      self.error = HostStore.describe(error)
    }
  }
}

private struct SharedChatFile: Identifiable {
  let url: URL
  var id: URL { url }
}

private struct ActivitySheet: UIViewControllerRepresentable {
  let url: URL

  func makeUIViewController(context: Context) -> UIActivityViewController {
    UIActivityViewController(activityItems: [url], applicationActivities: nil)
  }

  func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
