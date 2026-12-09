import AppKit
import ArgusCore
import ArgusUI
import SwiftUI

/// The project's icon: a file in the repo, or found automatically when empty.
struct IconSection: View {
  @Binding var draft: ArgusConfigDraft
  let repoRoot: String
  @State private var error: String?
  @Environment(\.theme) private var theme

  var body: some View {
    SectionIntro(
      title: "Icon",
      text: "Shown next to the project's name everywhere. Left empty, Argus uses the app icon or favicon it finds in the repo. Pick a PNG or ICO, an .appiconset or an Icon Composer .icon inside the project."
    )
    Section {
      TextField("Icon", text: $draft.icon, prompt: Text("Found automatically"))
      HStack {
        Button("Choose", action: choose)
        if !draft.icon.isEmpty {
          Button("Use the one Argus finds") { draft.icon = "" }
        }
      }
      if let error {
        Text(error).font(.scaled(.callout)).foregroundStyle(theme.error)
      }
    }
  }

  private func choose() {
    let panel = NSOpenPanel()
    panel.canChooseFiles = true
    // `.appiconset` and `.icon` are folders.
    panel.canChooseDirectories = true
    panel.treatsFilePackagesAsDirectories = true
    panel.allowsMultipleSelection = false
    panel.directoryURL = URL(fileURLWithPath: repoRoot)
    panel.message = "Choose the project's icon: a PNG or ICO, an .appiconset or an .icon folder."
    guard panel.runModal() == .OK, let url = panel.url else { return }
    guard let relative = Self.relativePath(of: url.path, in: repoRoot) else {
      error = "Pick something inside the project, so it works in every checkout."
      return
    }
    error = nil
    draft.icon = relative
  }

  /// `path` relative to `root`, or nil when it's outside it.
  static func relativePath(of path: String, in root: String) -> String? {
    let base = URL(fileURLWithPath: root).standardizedFileURL.resolvingSymlinksInPath().path
    let full = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath().path
    guard full.hasPrefix(base + "/") else { return nil }
    return String(full.dropFirst(base.count + 1))
  }
}
