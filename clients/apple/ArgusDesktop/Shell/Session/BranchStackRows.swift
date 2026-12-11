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
  /// Folded to its header, on every session's card.
  @AppStorage("argus:contextCard.stackFolded") private var folded = false

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let stack {
        // An inset panel, so the overview doesn't read as more of the card's actions.
        VStack(alignment: .leading, spacing: 0) {
          header(stack)
          ForEach(folded ? [] : stack.layers) { layer in
            Button {
              guard !layer.isCurrent else { return }
              MacTelemetry.capture(.contextCardUsed(action: .switchStackLayer))
              Task { await model.switchBranch(session, to: layer.branch, stackLayer: true) }
            } label: {
              StackLayerRow(layer: layer, name: stack.shortName(layer))
                .padding(.horizontal, 7)
                .frame(height: TextScale.shared(24))
                .background(
                  RoundedRectangle(cornerRadius: 6).fill(layer.isCurrent ? theme.accentSoft : .clear))
            }
            .buttonStyle(ContextRowButtonStyle())
            .help(layer.isCurrent ? "\(layer.branch) is checked out" : "Check out \(layer.branch)")
          }
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: theme.radiusSmall).fill(theme.bgTertiary))
        .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall).strokeBorder(theme.borderSubtle))
        .padding(.horizontal, 4)
        .padding(.vertical, 4)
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

  private func header(_ stack: SessionBranchStack) -> some View {
    Button {
      MacTelemetry.capture(.contextCardUsed(action: folded ? .unfoldStack : .foldStack))
      withAnimation(.snappy(duration: 0.2)) { folded.toggle() }
    } label: {
      HStack(spacing: 6) {
        Image(systemName: "square.stack.3d.up").font(.scaled(size: 10)).foregroundStyle(theme.textSecondary)
        Text("Stack").font(.scaled(size: 11, weight: .semibold)).foregroundStyle(theme.textSecondary)
        if let prefix = stack.sharedPrefix {
          Text(prefix)
            .font(.scaled(size: 11).monospaced())
            .foregroundStyle(theme.textMuted)
            .lineLimit(1)
            .truncationMode(.middle)
        }
        Spacer(minLength: 4)
        Text(summary(stack)).font(.scaled(size: 11)).foregroundStyle(theme.textMuted).fixedSize()
        Image(systemName: "chevron.down")
          .font(.scaled(size: 9, weight: .semibold))
          .foregroundStyle(theme.textMuted)
          .rotationEffect(.degrees(folded ? -90 : 0))
      }
      .padding(.horizontal, 7)
      .frame(height: TextScale.shared(22))
      .contentShape(Rectangle())
    }
    .buttonStyle(ContextRowButtonStyle())
    .help(folded ? "Show the stack's layers" : "Fold the stack to this line")
    .accessibilityLabel(folded ? "Show branch stack" : "Hide branch stack")
  }

  /// Folded, where the checkout sits in the stack; open, how many layers it has.
  private func summary(_ stack: SessionBranchStack) -> String {
    guard folded, let index = stack.layers.firstIndex(where: \.isCurrent) else { return "\(stack.layers.count) layers" }
    return "\(index + 1) of \(stack.layers.count)"
  }
}
