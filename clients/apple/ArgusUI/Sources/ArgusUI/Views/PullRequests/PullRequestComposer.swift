import ArgusCore
import SwiftUI

/// The comment box above the timeline: Write / Preview, then Comment and, while the
/// pull request is open, Close beside it.
public struct PullRequestComposer: View {
  @Binding var draft: String
  let busy: Bool
  let post: () -> Void
  /// Nil when it isn't open or the device can't close it.
  let close: (() -> Void)?
  let closeTitle: String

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
    PullRequestMarkdownField(draft: $draft, placeholder: "Leave a comment") {
      if let close {
        Btn(label: closeTitle, tone: .secondary, small: true, hugs: true, action: close).disabled(busy)
      }
      Btn(label: "Comment", small: true, hugs: true, action: post)
        .keyboardShortcut(.return, modifiers: .command)
        .disabled(busy || empty)
    }
    .panel()
  }
}

/// Write / Preview over a markdown field, then the actions on the trailing edge: the comment
/// box and the description's editor.
struct PullRequestMarkdownField<Actions: View>: View {
  @Environment(\.theme) private var theme
  @Binding var draft: String
  let placeholder: String
  @ViewBuilder let actions: () -> Actions
  @State private var previewing = false

  private var empty: Bool { draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  var body: some View {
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
            .overlay(alignment: .topLeading) {
              if draft.isEmpty {
                Text(placeholder).font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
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
        actions()
      }
      .controlSize(.small)
      .padding(8)
    }
  }
}
