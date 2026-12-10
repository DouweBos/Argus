import ArgusCore
import ArgusUI
import SwiftUI

/// The context card's branch stack: every layer of the stack the checkout belongs to, picking one checks it out.
struct BranchStackRows: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  let session: RemoteSession
  @State private var stack: SessionBranchStack?

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let stack {
        ContextCardRow(icon: Icon.stacked, title: "Branch Stack") {
          Text("\(stack.layers.count) layers").font(.scaled(size: 11)).foregroundStyle(theme.textSecondary)
        }
        .help("Branches built on each other from \(stack.trunk), held in this session")
        ForEach(stack.layers) { layer in
          Button {
            guard !layer.isCurrent else { return }
            MacTelemetry.capture(.contextCardUsed(action: .switchStackLayer))
            Task { await model.switchBranch(session, to: layer.branch) }
          } label: {
            StackLayerRow(layer: layer).padding(.horizontal, 7).frame(height: TextScale.shared(24))
          }
          .buttonStyle(ContextRowButtonStyle())
          .help(layer.isCurrent ? "\(layer.branch) is checked out" : "Check out \(layer.branch)")
        }
      }
    }
    .task(id: "\(session.id):\(session.branch):\(session.stackLayers ?? 0)") {
      guard (session.stackLayers ?? 0) > 1 else {
        stack = nil
        return
      }
      stack = try? await store.loadBranchStack(sessionId: session.id)
    }
  }
}
