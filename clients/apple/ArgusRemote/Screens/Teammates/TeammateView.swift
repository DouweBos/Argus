import ArgusUI
import SwiftUI

/// Talking to a teammate: its one chat, like a DM. Each Slack, Linear or
/// handoff thread sits in it as the message that started it. Its replies open
/// beside the chat where there's room, and on a screen of their own on a phone.
struct TeammateView: View {
  @Environment(\.theme) private var theme
  @Environment(\.horizontalSizeClass) private var sizeClass
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store

  let teammateId: String
  /// Nil, or the main chat's id, is the main chat; any other is a side thread.
  let threadId: String?

  @State private var startingFresh = false

  private var teammate: TeammatesStore.Teammate? { store.teammate(teammateId) }
  private var mainThread: TeammatesStore.Thread? { store.mainThread(teammateId: teammateId) }
  private var sideId: String? { threadId == mainThread?.id ? nil : threadId }
  private var sideThread: TeammatesStore.Thread? { sideId.flatMap { store.thread(teammateId: teammateId, threadId: $0) } }
  /// Room for a thread beside the chat, as on the Mac.
  private var besides: Bool { sizeClass == .regular }
  /// A phone shows a side thread on a screen of its own, pushed over the chat.
  private var sideAlone: Bool { sideId != nil && !besides }

  var body: some View {
    content
      .background(theme.bg.ignoresSafeArea())
      .navigationTitle(teammate?.name ?? "Teammate")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .principal) { header }
        if !sideAlone {
          if host.hasControl {
            ToolbarItem(placement: .topBarTrailing) {
              Button { Task { await startFresh() } } label: { Label("Start Fresh", systemImage: Icon.compose) }
                .disabled(startingFresh || host.connection != .ready)
            }
          }
          ToolbarItem(placement: .topBarTrailing) { settingsLink }
        } else if host.hasControl, let id = sideId {
          ToolbarItem(placement: .topBarTrailing) {
            Button { Task { await archive(id) } } label: { Label("Archive", systemImage: Icon.archive) }
          }
        }
      }
      .task {
        if teammate == nil { await store.loadDetail(id: teammateId) }
        await store.loadThreads(teammateId: teammateId)
      }
  }

  @ViewBuilder
  private var content: some View {
    if sideAlone, let sideId {
      TeammateChatView(teammateId: teammateId, threadId: sideId, onShowThread: show)
    } else {
      HStack(spacing: 0) {
        TeammateChatView(
          teammateId: teammateId, threadId: nil,
          anchors: store.anchorMessages(teammateId: teammateId, openThreadId: sideId), onShowThread: show
        )
        .environment(\.openTeammateThread) { anchor in
          Telemetry.capture(.teammateThreadOpened(surface: anchor.surface))
          show(anchor.threadId)
        }
        .frame(maxWidth: .infinity)
        if let sideId {
          Divider()
          threadPane(sideId).frame(width: 380)
        }
      }
    }
  }

  /// The teammate's name over its handle, so it's clear what to type to reach it
  /// from Slack or Linear. A side thread on its own shows its title over where it came from.
  @ViewBuilder
  private var header: some View {
    if sideAlone, let thread = sideThread {
      headerLines(TeammateThreadText.title(thread), TeammateThreadText.meta(thread))
    } else if let teammate {
      headerLines(teammate.name, "@\(teammate.handle)\(teammate.enabled ? "" : " · paused")")
    }
  }

  private func headerLines(_ title: String, _ subtitle: String) -> some View {
    VStack(spacing: 0) {
      Text(title).font(.scaled(.subheadline).weight(.semibold)).lineLimit(1)
      Text(subtitle).font(.scaled(.caption)).foregroundStyle(theme.textSecondary).lineLimit(1)
    }
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.isHeader)
  }

  /// A thread's replies beside the chat, with its own way out.
  private func threadPane(_ id: String) -> some View {
    VStack(spacing: 0) {
      HStack(spacing: 8) {
        if let icon = sideThread?.surface.icon {
          Image(systemName: icon).foregroundStyle(theme.textSecondary).accessibilityHidden(true)
        }
        Text(sideThread.map(TeammateThreadText.title) ?? "Thread")
          .font(.scaled(.headline)).lineLimit(1)
        Spacer()
        if host.hasControl {
          Button { Task { await archive(id) } } label: { Image(systemName: Icon.archive) }
            .accessibilityLabel("Archive")
        }
        Button { replaceTop(with: .teammate(id: teammateId, page: .chat(threadId: nil))) } label: {
          Image(systemName: "xmark")
        }
        .accessibilityLabel("Close")
      }
      .padding(.horizontal, 14).padding(.vertical, 10)
      Divider()
      TeammateChatView(teammateId: teammateId, threadId: id, onShowThread: show)
        .id(id)
    }
  }

  /// Profile, soul, projects, autonomy, duties and memory, one row each.
  private var settingsLink: some View {
    NavigationLink(value: Route.teammate(id: teammateId, page: .overview)) {
      Label("Settings", systemImage: Icon.gear)
    }
  }

  /// A thread opens beside the chat where there's room; on a phone it's pushed over it, so back returns.
  private func show(_ id: String) {
    let route = Route.teammate(id: teammateId, page: .chat(threadId: id))
    if besides {
      if id != sideId { replaceTop(with: route) }
    } else {
      router.push(route)
    }
  }

  /// The pane swaps in place: the chat stays put, only the route's thread changes.
  private func replaceTop(with route: Route) {
    var transaction = Transaction()
    transaction.disablesAnimations = true
    withTransaction(transaction) { router.replaceTop(with: route, dropping: 1) }
  }

  private func startFresh() async {
    startingFresh = true
    _ = await store.openThread(teammateId: teammateId, fresh: true)
    startingFresh = false
    if sideId != nil, besides { replaceTop(with: .teammate(id: teammateId, page: .chat(threadId: nil))) }
  }

  private func archive(_ id: String) async {
    await store.archiveThread(teammateId: teammateId, threadId: id)
    if besides {
      replaceTop(with: .teammate(id: teammateId, page: .chat(threadId: nil)))
    } else {
      router.pop()
    }
  }
}
