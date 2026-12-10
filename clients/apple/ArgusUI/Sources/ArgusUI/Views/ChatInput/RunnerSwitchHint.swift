import SwiftUI

/// "Switches to Codex when this reply finishes": a picked runner waiting on the turn in progress.
public struct RunnerSwitchHint: View {
  @Environment(\.theme) private var theme
  let text: String

  public init(_ text: String) {
    self.text = text
  }

  public var body: some View {
    Label(text, systemImage: Icon.continueOn)
      .font(.scaled(size: 12, weight: .medium))
      .foregroundStyle(theme.textMuted)
      .padding(.horizontal, 4)
  }
}
