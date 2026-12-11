import ArgusUI
import SwiftUI

/// What the last git command from a menu or key has to say.
struct GitNotice: Equatable {
  let sessionId: String
  var running: GitMenuAction?
  var message: String?
}

/// A git command's progress, refusal or failure, floated over whichever panel it ran from.
struct GitCommandNotice: View {
  @Environment(\.theme) private var theme
  @Environment(DesktopModel.self) private var model

  var body: some View {
    if let notice = model.gitNotice, showsHere(notice.sessionId) {
      // Opaque: it floats over the composer and transcript, which a translucent fill lets show through.
      content(notice)
        .clipShape(.rect(cornerRadius: theme.radius))
        .floatingSurface()
        .frame(maxWidth: 520)
        .padding(12)
    }
  }

  /// The session on screen, or another repository of its cross-project session, whose card rows act on it.
  private func showsHere(_ id: String) -> Bool {
    guard let routed = model.route.sessionId else { return false }
    if id == routed { return true }
    guard let session = model.session(routed) else { return false }
    return model.store.crossProjectRepos(of: session).contains { $0.sessionId == id }
  }

  @ViewBuilder
  private func content(_ notice: GitNotice) -> some View {
    let workspace = model.git.workspace(notice.sessionId)
    if let message = notice.message {
      Banner(text: message, onDismiss: { model.gitNotice = nil })
        .task(id: notice) {
          try? await Task.sleep(for: .seconds(4))
          if model.gitNotice == notice { model.gitNotice = nil }
        }
    } else if let label = workspace?.hostBusy ?? notice.running.map({ _ in "Reading the repository" }) {
      HStack(spacing: 8) {
        ProgressView().controlSize(.small)
        Text(label)
      }
      .padding(10)
    } else if model.sessionPanel != .git, let workspace, let failure = workspace.failure {
      // The git panel shows its own banner.
      GitFailureBanner(
        workspace: workspace, session: model.session(notice.sessionId), failure: failure,
        canRetry: workspace.canRetry, inset: false
      ) { workspace.hostError = nil }
    }
  }
}
