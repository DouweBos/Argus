import ArgusUI
import SwiftUI

/// A teammate's threads beside its one chat: Slack, Linear, handoffs and
/// chats it started fresh from. Picking one opens it on its own screen.
struct TeammateThreadsSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(TeammatesStore.self) private var store

  let teammateId: String
  let onPick: (String) -> Void

  private var threads: [TeammatesStore.Thread] { store.sideThreads(teammateId: teammateId) }

  var body: some View {
    NavigationStack {
      List {
        ForEach(threads) { thread in
          Button {
            dismiss()
            onPick(thread.id)
          } label: {
            TeammateThreadRow(thread: thread)
          }
          .foregroundStyle(.primary)
          .swipeActions {
            if host.hasControl {
              Button("Archive", systemImage: Icon.archive) {
                Task { await store.archiveThread(teammateId: teammateId, threadId: thread.id) }
              }
              .tint(theme.warning)
            }
          }
        }
      }
      .emptyState(when: threads.isEmpty) {
        EmptyState(
          icon: "bubble.left.and.bubble.right", title: "No threads",
          body: "Conversations from Slack, Linear and other teammates show up here.")
      }
      .navigationTitle("Threads")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
      }
    }
    .presentationDetents([.medium, .large])
  }
}

/// One thread in a list: what it's about, where it started and when it last had a message.
struct TeammateThreadRow: View {
  @Environment(\.theme) private var theme
  let thread: TeammatesStore.Thread

  static func title(_ thread: TeammatesStore.Thread) -> String {
    let title = thread.title.trimmingCharacters(in: .whitespacesAndNewlines)
    return title.isEmpty ? "New conversation" : title
  }

  static func meta(_ thread: TeammatesStore.Thread) -> String {
    "\(thread.surface.label ?? "Earlier chat") · \(Labels.timeAgo(thread.lastActiveAt))"
  }

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: thread.surface.icon ?? Icon.history)
        .foregroundStyle(theme.textSecondary)
        .frame(width: 22)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(Self.title(thread)).lineLimit(1)
        HStack(spacing: 4) {
          if thread.failure != nil {
            Image(systemName: Icon.warning).foregroundStyle(theme.error).accessibilityLabel("Stopped")
          }
          Text(Self.meta(thread))
        }
        .font(.scaled(.footnote)).foregroundStyle(.secondary).lineLimit(1)
      }
    }
    .contentShape(.rect)
  }
}
