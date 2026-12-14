import ArgusCore
import SwiftUI

/// Editing the description: the app owns the draft, the confirmation and the write.
public struct PullRequestDescriptionEditor {
  public var draft: Binding<String>
  public var isEditing: Bool
  public var saving: Bool
  /// The last save's failure, shown above the editor.
  public var error: String?
  public var begin: () -> Void
  public var save: () -> Void
  public var cancel: () -> Void

  public init(
    draft: Binding<String>, isEditing: Bool, saving: Bool, error: String?, begin: @escaping () -> Void,
    save: @escaping () -> Void, cancel: @escaping () -> Void
  ) {
    self.draft = draft
    self.isEditing = isEditing
    self.saving = saving
    self.error = error
    self.begin = begin
    self.save = save
    self.cancel = cancel
  }
}

/// The description in its own card: who wrote or last edited it, the full body (or its
/// editor), reactions.
public struct PullRequestDescriptionCard: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  let canReact: Bool
  let react: (Reaction.Content, Bool) -> Void
  /// Nil when the viewer may not edit it.
  let editor: PullRequestDescriptionEditor?

  public init(
    _ pr: PullRequestOverview, canReact: Bool, react: @escaping (Reaction.Content, Bool) -> Void,
    editor: PullRequestDescriptionEditor?
  ) {
    self.pr = pr
    self.canReact = canReact
    self.react = react
    self.editor = editor
  }

  private var editing: PullRequestDescriptionEditor? { editor.flatMap { $0.isEditing ? $0 : nil } }

  public var body: some View {
    let blocks = pr.descriptionBlocks
    if blocks.isEmpty, editing == nil {
      HStack(spacing: 8) {
        Text("No description provided.").font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
        editButton
      }
    } else {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 6) {
          PersonAvatar(pr.author, size: 20)
          Text(header).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary).lineLimit(1)
          Spacer(minLength: 6)
          if editing == nil { editButton }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(theme.bgTertiary.opacity(0.5))
        Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
        if let editing {
          if let error = editing.error {
            Banner(text: error, tone: .danger, wraps: true).padding([.horizontal, .top], 12)
          }
          field(editing)
          if !pr.reactions.isEmpty {
            Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
            reactions.padding(12)
          }
        } else {
          VStack(alignment: .leading, spacing: 12) {
            PullRequestTextBlocksView(blocks)
            reactions
          }
          .padding(12)
        }
      }
      .panel()
    }
  }

  @ViewBuilder
  private var editButton: some View {
    if let editor {
      Button("Edit", action: editor.begin).buttonStyle(.accentLink).font(.scaled(size: 12, weight: .medium))
    }
  }

  private var reactions: some View {
    PullRequestReactionsBar(pr.reactions, toggle: canReact && !pr.nodeId.isEmpty ? react : nil)
  }

  private func field(_ editing: PullRequestDescriptionEditor) -> some View {
    PullRequestMarkdownField(draft: editing.draft, placeholder: "Describe this pull request") {
      Btn(label: "Cancel", tone: .secondary, small: true, hugs: true, action: editing.cancel)
        .disabled(editing.saving)
      Btn(label: "Save", small: true, hugs: true, busy: editing.saving, action: editing.save)
        .keyboardShortcut(.return, modifiers: .command)
        .disabled(editing.saving)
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
