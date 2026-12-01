import SwiftUI

/// Where a code block was copied from, for telemetry: a chat, or any other markdown (previews, notebooks, runs).
public enum CodeCopySurface: String, Sendable {
  case chat, other
}

extension EnvironmentValues {
  @Entry public var codeCopySurface: CodeCopySurface = .other
}

/// A code block's copy button: a small boxed icon over the block's top
/// trailing corner that copies just its code, with a check for a moment after.
/// Always shown, as a phone has no hover; the Mac's chat draws its own on hover.
public struct CodeCopyButton: View {
  /// Called after every copy, for the app's telemetry, as `MermaidRenderer.onRender` is.
  @MainActor public static var onCopy: ((CodeCopySurface) -> Void)?

  @Environment(\.theme) private var theme
  @Environment(\.codeCopySurface) private var surface
  let code: String
  @State private var copied = false

  public init(code: String) {
    self.code = code
  }

  public var body: some View {
    Button {
      Clipboard.copy(code)
      Self.onCopy?(surface)
      copied = true
    } label: {
      Image(systemName: copied ? Icon.check : Icon.copy)
        .font(.scaled(size: 11, weight: .medium))
        .foregroundStyle(theme.textSecondary)
        .frame(width: 24, height: 24)
        .background(theme.bgSecondary, in: RoundedRectangle(cornerRadius: theme.radiusSmall))
        .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.border, lineWidth: 1))
        // A finger needs more than the 24 points it draws.
        .padding(8)
        .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel("Copy code")
    .task(id: copied) {
      guard copied else { return }
      try? await Task.sleep(for: .seconds(1.5))
      copied = false
    }
  }
}
