import ArgusCore
import SwiftUI

/// The comment box above the timeline: Write / Preview, then Comment and, while the
/// pull request is open, Close beside it.
public struct PullRequestComposer: View {
  @Environment(\.theme) private var theme
  @Binding var draft: String
  let busy: Bool
  let post: () -> Void
  /// Nil when it isn't open or the device can't close it.
  let close: (() -> Void)?
  let closeTitle: String
  @State private var previewing = false
  @FocusState private var focused: Bool

  public init(
    draft: Binding<String>, busy: Bool, closeTitle: String = "Close pull request", post: @escaping () -> Void,
    close: (() -> Void)?
  ) {
    _draft = draft
    self.busy = busy
    self.closeTitle = closeTitle
    self.post = post
    self.close = close
  }

  private var empty: Bool { draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Picker("Mode", selection: $previewing) {
        Text("Write").tag(false)
        Text("Preview").tag(true)
      }
      .pickerStyle(.segmented)
      .labelsHidden()
      .fixedSize()
      .padding(8)
      Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
      Group {
        if previewing {
          ScrollView {
            if empty {
              Text("Nothing to preview").font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
              MarkdownView(text: draft, baseSize: 13).frame(maxWidth: .infinity, alignment: .leading)
            }
          }
        } else {
          TextEditor(text: $draft)
            .font(.scaled(size: 13))
            .scrollContentBackground(.hidden)
            .focused($focused)
            .overlay(alignment: .topLeading) {
              if draft.isEmpty {
                Text("Leave a comment").font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
                  .padding(.horizontal, 5).padding(.vertical, 1)
                  .allowsHitTesting(false)
              }
            }
        }
      }
      .frame(minHeight: 90, maxHeight: 220)
      .padding(8)
      Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
      HStack(spacing: 8) {
        Text("Markdown is supported").font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
        Spacer(minLength: 8)
        if let close {
          Button(closeTitle, action: close).disabled(busy)
        }
        Button("Comment", action: post)
          .buttonStyle(.borderedProminent)
          .keyboardShortcut(.return, modifiers: .command)
          .disabled(busy || empty)
      }
      .controlSize(.small)
      .padding(8)
    }
    .panel()
  }
}

/// The description in its own card: who wrote or last edited it, the full body, reactions.
public struct PullRequestDescriptionCard: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  let canReact: Bool
  let react: (Reaction.Content, Bool) -> Void
  let edit: (() -> Void)?

  public init(
    _ pr: PullRequestOverview, canReact: Bool, react: @escaping (Reaction.Content, Bool) -> Void,
    edit: (() -> Void)?
  ) {
    self.pr = pr
    self.canReact = canReact
    self.react = react
    self.edit = edit
  }

  public var body: some View {
    let blocks = pr.descriptionBlocks
    if blocks.isEmpty {
      Text("No description provided.").font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
    } else {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 6) {
          PersonAvatar(pr.author, size: 20)
          Text(header).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary).lineLimit(1)
          Spacer(minLength: 6)
          if let edit {
            Button("Edit", action: edit).buttonStyle(.accentLink).controlSize(.small)
          }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(theme.bgTertiary.opacity(0.5))
        Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
        VStack(alignment: .leading, spacing: 12) {
          PullRequestTextBlocksView(blocks)
          PullRequestReactionsBar(pr.reactions, toggle: canReact && !pr.nodeId.isEmpty ? react : nil)
        }
        .padding(12)
      }
      .panel()
    }
  }

  private var header: AttributedString {
    var out = AttributedString()
    if let editor = pr.lastEditedBy, let at = pr.lastEditedAt {
      out += AttributedString("Last edited by ")
      var name = AttributedString(editor)
      name.font = .scaled(size: 12, weight: .semibold)
      out += name
      out += AttributedString(" \(RelativeTime.text(at))")
    } else {
      var name = AttributedString(pr.author?.login ?? "Someone")
      name.font = .scaled(size: 12, weight: .semibold)
      out += name
      out += AttributedString(" opened this \(RelativeTime.text(pr.createdAt))")
    }
    return out
  }
}
