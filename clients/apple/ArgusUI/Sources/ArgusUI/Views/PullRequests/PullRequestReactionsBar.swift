import ArgusCore
import SwiftUI

/// Each emoji with its count, highlighted when it includes yours, and a smiley that
/// opens the picker. Toggling updates the row at once; the host's answer replaces it.
public struct PullRequestReactionsBar: View {
  @Environment(\.theme) private var theme
  let reactions: [Reaction]
  /// Nil without control, or from a host that can't address the subject: counts only.
  let toggle: ((Reaction.Content, Bool) -> Void)?
  @State private var local: [Reaction]?
  @State private var picking = false

  public init(_ reactions: [Reaction], toggle: ((Reaction.Content, Bool) -> Void)?) {
    self.reactions = reactions
    self.toggle = toggle
  }

  private var shown: [Reaction] { local ?? reactions }

  public var body: some View {
    ChipFlowLayout(spacing: 6, lineSpacing: 6) {
      if toggle != nil {
        Button { picking = true } label: {
          Image(systemName: "face.smiling")
            .font(.scaled(size: 12))
            .foregroundStyle(theme.textSecondary)
            .frame(width: 26, height: 22)
            .overlay(Capsule().stroke(theme.border, lineWidth: 1))
        }
        .buttonStyle(.argusPlain)
        .help("Add a reaction")
        .accessibilityLabel("Add a reaction")
        .popover(isPresented: $picking) { picker.presentationCompactAdaptation(.popover) }
      }
      ForEach(shown) { reaction in
        Button { tap(reaction.content) } label: { chip(reaction) }
          .buttonStyle(.argusPlain)
          .disabled(toggle == nil)
          .accessibilityLabel("\(reaction.content.emoji) \(reaction.count)\(reaction.mine ? ", including yours" : "")")
      }
    }
    .onChange(of: reactions) { local = nil }
  }

  private func chip(_ reaction: Reaction) -> some View {
    HStack(spacing: 4) {
      Text(reaction.content.emoji).font(.scaled(size: 12))
      Text("\(reaction.count)")
        .font(.scaled(size: 11, weight: .medium))
        .foregroundStyle(reaction.mine ? theme.accent : theme.textSecondary)
    }
    .padding(.horizontal, 8)
    .frame(height: 22)
    .background(reaction.mine ? theme.accentSoft : .clear, in: Capsule())
    .overlay(Capsule().stroke(reaction.mine ? theme.accentBorder : theme.border, lineWidth: 1))
  }

  private var picker: some View {
    HStack(spacing: 2) {
      ForEach(Reaction.Content.allCases, id: \.self) { content in
        let mine = shown.contains { $0.content == content && $0.mine }
        Button {
          picking = false
          tap(content)
        } label: {
          Text(content.emoji)
            .font(.scaled(size: 17))
            .frame(width: 32, height: 32)
            .background(mine ? theme.accentSoft : .clear, in: RoundedRectangle(cornerRadius: 6))
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel(content.rawValue.replacingOccurrences(of: "_", with: " ").lowercased())
      }
    }
    .padding(6)
  }

  private func tap(_ content: Reaction.Content) {
    guard let toggle else { return }
    let reacted = shown.contains { $0.content == content && $0.mine }
    local = Reaction.toggled(shown, content)
    toggle(content, reacted)
  }
}
