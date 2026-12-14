import ArgusCore
import SwiftUI

/// A body as the host prepared it: markdown blocks, and each `<details>` as a collapsed
/// disclosure. Never folds anything else; HTML comments are already gone.
public struct PullRequestTextBlocksView: View {
  @Environment(\.theme) private var theme
  let blocks: [PullRequestOverview.TextBlock]
  var baseSize: CGFloat

  public init(_ blocks: [PullRequestOverview.TextBlock], baseSize: CGFloat = 13) {
    self.blocks = blocks
    self.baseSize = baseSize
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
        if block.isDetails {
          DetailsBlock(block: block, baseSize: baseSize)
        } else {
          MarkdownView(text: block.markdown, baseSize: baseSize).selectableWithoutPills(block.markdown)
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct DetailsBlock: View {
  @Environment(\.theme) private var theme
  let block: PullRequestOverview.TextBlock
  let baseSize: CGFloat
  @State private var expanded = false

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Button {
        withAnimation(.snappy(duration: 0.15)) { expanded.toggle() }
      } label: {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          Image(systemName: "chevron.right")
            .font(.scaled(size: baseSize - 3, weight: .semibold))
            .foregroundStyle(theme.textMuted)
            .rotationEffect(.degrees(expanded ? 90 : 0))
          MarkdownView(text: block.summary ?? "Details", baseSize: baseSize)
            .allowsHitTesting(false)
        }
        .contentShape(Rectangle())
      }
      .buttonStyle(.argusPlain)
      .accessibilityAddTraits(.isButton)
      .accessibilityValue(expanded ? "Expanded" : "Collapsed")
      if expanded, !block.markdown.isEmpty {
        MarkdownView(text: block.markdown, baseSize: baseSize)
          .selectableWithoutPills(block.markdown)
          .padding(.leading, baseSize + 2)
      }
    }
  }
}

extension View {
  /// Selectable text drops `EntityPillRenderer`'s capsules, so a block with pills keeps its pills instead.
  @ViewBuilder fileprivate func selectableWithoutPills(_ markdown: String) -> some View {
    if markdown.contains("argus://") { self } else { textSelection(.enabled) }
  }
}
