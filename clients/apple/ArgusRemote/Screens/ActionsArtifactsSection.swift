import ArgusUI
import SwiftUI

/// A finished run's artifacts: download one to the phone, then share it or save it to Files.
struct ActionsArtifactsSection: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  @Environment(HostStore.self) private var host

  let sessionId: String
  let run: ArgusProtocol.CiRun

  @State private var artifacts: [ArgusProtocol.CiArtifact]?
  @State private var downloading: Int?
  @State private var saved: [Int: URL] = [:]
  @State private var failure: String?

  private static let phoneLimit = 8.0 * 1024 * 1024

  var body: some View {
    // A stack, not a Group: an empty Group drops its modifiers, and with them the load.
    VStack(alignment: .leading, spacing: theme.space) {
      if let artifacts, !artifacts.isEmpty {
        SectionHeader(title: "Artifacts", count: artifacts.count)
        if let failure {
          Banner(
            text: failure, tone: .danger, actionLabel: "Open on GitHub",
            action: { URL(string: run.url).map { openURL($0) } }, onDismiss: { self.failure = nil }, wraps: true)
        }
        Card {
          ForEach(artifacts, id: \.id) { artifact in
            CiArtifactRow(artifact: artifact) { control(artifact) }
          }
        }
      }
    }
    .task(id: run.id) {
      artifacts = (try? await host.actionsArtifacts(sessionId: sessionId, runId: Int(run.id))) ?? []
    }
  }

  @ViewBuilder
  private func control(_ artifact: ArgusProtocol.CiArtifact) -> some View {
    let id = Int(artifact.id)
    if artifact.sizeInBytes > Self.phoneLimit, let url = URL(string: run.url) {
      // The computer won't send more than this over the gateway; GitHub has it.
      Btn(label: "On GitHub", tone: .ghost, small: true, icon: Icon.openExternal, hugs: true) { openURL(url) }
    } else if let file = saved[id] {
      ShareLink(item: file) {
        Label("Save", systemImage: Icon.share)
      }
      .font(.scaled(size: 14, weight: .medium))
    } else {
      Btn(label: "Download", tone: .secondary, small: true, icon: Icon.download, hugs: true, busy: downloading == id) {
        Task { await download(id) }
      }
      .disabled(downloading != nil)
    }
  }

  /// The host counts the download; the zip lands in the phone's temporary files until shared.
  private func download(_ id: Int) async {
    downloading = id
    failure = nil
    defer { downloading = nil }
    do {
      let file = try await host.actionsArtifactDownload(sessionId: sessionId, artifactId: id)
      guard let data = Data(base64Encoded: file.data) else {
        failure = "The artifact arrived unreadable."
        return
      }
      let folder = FileManager.default.temporaryDirectory.appendingPathComponent("artifacts/\(id)", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      let url = folder.appendingPathComponent(file.name)
      try data.write(to: url, options: .atomic)
      saved[id] = url
    } catch {
      guard !HostStore.isCancellation(error) else { return }
      failure = HostStore.describe(error)
    }
  }
}
