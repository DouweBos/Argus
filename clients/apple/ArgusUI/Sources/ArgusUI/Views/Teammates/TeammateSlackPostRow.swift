import ArgusCore
import SwiftUI

/// A reply the teammate posted to the Slack thread, right after the turn
/// that wrote it. With control it can be edited in place or deleted from Slack.
public struct TeammateSlackPostRow: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(TeammatesStore.self) private var teammates: TeammatesStore?
  let message: RemoteMessage
  let post: RemoteMessageSlackPost

  public init(message: RemoteMessage, post: RemoteMessageSlackPost) {
    self.message = message
    self.post = post
  }

  private var text: String { message.textBlocks.joined(separator: "\n") }
  private var editor: SlackPostEditor? { teammates?.slackPosts }
  private var canChange: Bool { host.hasControl && editor != nil }

  public var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      header
      if let editor, editor.isEditing(post) {
        TeammateSlackPostEditor(editor: editor)
      } else {
        Text(verbatim: text)
          .font(.scaled(.body))
          .foregroundStyle(theme.text)
          .textSelection(.enabled)
          .frame(maxWidth: .infinity, alignment: .leading)
          .contentShape(.rect)
          .contextMenu { if canChange { menu } }
      }
      if let message = editor?.errorMessage(for: post) {
        Label(message, systemImage: Icon.warning)
          .font(.scaled(.footnote))
          .foregroundStyle(theme.error)
      }
    }
    .padding(.leading, 10)
    .overlay(alignment: .leading) {
      Rectangle().fill(theme.border).frame(width: 2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var header: some View {
    HStack(spacing: 5) {
      Image(systemName: ArgusProtocol.TeammateThreadSurface.slack.icon ?? Icon.chat)
        .font(.scaled(size: 10, weight: .semibold))
        .accessibilityHidden(true)
      Text("Sent to Slack")
      if post.editedAt != nil { Text("· edited") }
    }
    .font(.scaled(.caption))
    .foregroundStyle(theme.textMuted)
  }

  @ViewBuilder private var menu: some View {
    Button("Edit", systemImage: Icon.pencil) { editor?.begin(post, text: text) }
    Button("Delete", systemImage: Icon.trash, role: .destructive) { editor?.confirmDelete(post) }
  }
}

/// The reply's text open for editing: ⌘↩ saves, Esc cancels.
private struct TeammateSlackPostEditor: View {
  @Environment(\.theme) private var theme
  @Bindable var editor: SlackPostEditor
  @FocusState private var focused: Bool

  private var text: Binding<String> {
    Binding(get: { editor.draft?.text ?? "" }, set: { editor.draft?.text = $0 })
  }

  private var empty: Bool { text.wrappedValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  var body: some View {
    VStack(alignment: .trailing, spacing: 8) {
      TextEditor(text: text)
        .font(.scaled(.body))
        .scrollContentBackground(.hidden)
        .focused($focused)
        .frame(minHeight: 64, maxHeight: 220)
        .fixedSize(horizontal: false, vertical: true)
        .padding(6)
        .background(theme.bgSecondary, in: RoundedRectangle(cornerRadius: theme.radiusSmall))
        .overlay {
          RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.accentBorder, lineWidth: 1)
        }
      HStack(spacing: 8) {
        Btn(label: "Cancel", tone: .secondary, small: true, hugs: true) { editor.cancel() }
          .keyboardShortcut(.cancelAction)
        Btn(label: "Save", small: true, hugs: true, busy: editor.busy) { Task { await editor.save() } }
          .keyboardShortcut(.return, modifiers: .command)
          .disabled(empty || editor.busy)
      }
    }
    .onAppear { focused = true }
  }
}

extension View {
  /// "Delete this message from Slack?" for the reply its editor is asking about.
  public func slackPostDeleteConfirmation(_ editor: SlackPostEditor?) -> some View {
    modifier(SlackPostDeleteConfirmation(editor: editor))
  }
}

private struct SlackPostDeleteConfirmation: ViewModifier {
  let editor: SlackPostEditor?

  func body(content: Content) -> some View {
    if let editor {
      content.alert(
        "Delete this message from Slack?",
        isPresented: Binding(
          get: { editor.confirmingDelete != nil }, set: { if !$0 { editor.confirmingDelete = nil } })
      ) {
        Button("Delete", role: .destructive) { Task { await editor.delete() } }
        Button("Cancel", role: .cancel) { editor.confirmingDelete = nil }
      } message: {
        Text("It's removed from the Slack thread for everyone in it.")
      }
    } else {
      content
    }
  }
}
