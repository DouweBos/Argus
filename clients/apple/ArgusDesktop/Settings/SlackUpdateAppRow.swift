import AppKit
import ArgusCore
import ArgusUI
import SwiftUI

/// A connected app missing a scope Argus now asks for: the manifest to paste, and where.
struct SlackUpdateAppRow: View {
  @Environment(HostSettingsModel.self) private var host
  @Environment(\.openURL) private var openURL
  let status: ArgusProtocol.SlackStatus
  let warning: String
  @State private var copied = false

  var body: some View {
    SettingsRow("Update the Slack app", description: warning) {
      HStack(spacing: 8) {
        Button(copied ? "Copied" : "Copy manifest") { Task { await copyManifest() } }
        if let app = status.app, let url = SlackAppLinks.page(app, "app-manifest") {
          Button("Open manifest") { openURL(url) }
        } else {
          Button("Open Slack apps") { openURL(SlackAppLinks.apps) }
        }
      }
    }
  }

  private func copyManifest() async {
    let name = status.app?.name ?? status.botName
    guard let manifest = await host.run(ArgusProtocol.Commands.SlackManifest.self, .init(name: name)) else {
      return
    }
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(manifest, forType: .string)
    copied = true
    try? await Task.sleep(for: .seconds(2))
    copied = false
  }
}
