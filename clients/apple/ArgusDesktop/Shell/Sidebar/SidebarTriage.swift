import ArgusCore
import ArgusUI
import SwiftUI

/// A session's sidebar menu, wherever its row sits: its project, Needs you or the scratch pads.
struct SidebarSessionMenu: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  let session: RemoteSession

  private var stack: StackActions { StackActions(model: model, store: store) }

  var body: some View {
    if !session.isDriveMissing {
      Button("Open in New Tab") {
        model.openTab(DesktopLocation(route: .session(id: session.id, agentId: nil), host: model.host(ofSession: session.id)))
      }
    }
    PullRequestWatchButton(session: session)
    Divider()
    SessionTriageMenu(session: session) { model.triageSheet = $0 }
    Divider()
    if session.kind == .worktree, session.status == .ready, !session.isUnavailable, session.compareGroup == nil {
      Button("New Session on Top of This One") { model.newSessionParent = session }
      if !stack.members(of: session).isEmpty {
        Button("Restack") { Task { await stack.restack(session) } }
        Button("Land Stack") { Task { await stack.land(session) } }
      }
      Divider()
    }
    switch session.kind {
    case .worktree:
      Button("Rename Session") { model.renamingSession = session }
      Button("Delete Session") { model.deletingSession = session }
    case .scratchPad:
      Button("Rename Scratch Pad") { model.renamingSession = session }
      Button("Delete Scratch Pad") { model.deletingSession = session }
    case .projectRoot, .automationHost, .assistant:
      EmptyView()
    }
  }
}

/// Session rows with their menu, a compare run's under its header; `caption` adds a line under the
/// title, as Needs you names the project.
/// A stacked session sits under its parent when both are in these rows; apart, it says what it's on.
struct SidebarSessionRows: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  let sessions: [RemoteSession]
  var caption: (RemoteSession) -> String? = { _ in nil }

  var body: some View {
    let arranged = SessionStack.arrange(sessions, session: { $0 }, all: store.sessionsByRepo.values.flatMap { $0 })
    ForEach(CompareGroup.split(arranged.items)) { item in
      switch item {
      case .session(let session): row(session, nesting: arranged.nesting[session.id] ?? .none)
      case .group(let run):
        // A compare run's slots sort as one, so they share a section under their run's header.
        SidebarCompareHeader(run: run)
        ForEach(run.sessions) { session in
          row(session, title: session.compareGroup.map(store.compareSlotTitle), indent: 1)
        }
      }
    }
  }

  /// A compare slot sits one level under its run's header; a stacked session under its parent.
  private func row(
    _ session: RemoteSession, title: String? = nil, indent: Int? = nil, nesting: SessionStack.Nesting = .none
  ) -> some View {
    // A linked repo's git panel is still its cross-project session's.
    let routed = model.route.sessionId
    let selected = routed == session.id || (routed.flatMap { store.session(id: $0)?.crossProjectOf } == session.id)
    return SidebarRow(selected: selected, enabled: !session.isDriveMissing) {
      model.open(session: session.id)
    } content: {
      SidebarSessionRow(
        session: session, agents: store.agents(inSession: session),
        caption: [caption(session), nesting.caption, session.crossProjectCaption].compactMap { $0 }.joined(separator: " · ").nilIfEmpty,
        title: title, indent: indent ?? nesting.depth, stacked: nesting.depth > 0)
    }
    .contextMenu { SidebarSessionMenu(session: session) }
  }
}

/// Every session that's waiting on you, from every project, above the projects.
struct NeedsYouSidebarSection: View {
  @Environment(HostStore.self) private var store
  let sessions: [RemoteSession]

  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      SidebarSectionHeader(title: "Needs you")
      SidebarSessionRows(sessions: sessions) { session in
        session.isOutsideProjects ? "Scratch pad" : store.projects.first { $0.repoRoot == session.repoRoot }?.name
      }
    }
  }
}

/// Done and snoozed sessions, folded under one quiet row until asked for.
struct FoldedSessions: View {
  let triage: SessionTriage
  @Binding var expanded: Bool

  var body: some View {
    if !triage.folded.isEmpty {
      SidebarRow(selected: false) { expanded.toggle() } content: {
        FoldedSessionsLabel(triage.foldedLabel, expanded: expanded)
          .padding(.vertical, 3)
      }
      .help(expanded ? "Hide done and snoozed sessions" : "Show done and snoozed sessions")
      if expanded {
        SidebarSessionRows(sessions: triage.done)
          .opacity(0.7)
        SidebarSessionRows(sessions: triage.snoozed)
      }
    }
  }
}

/// "3 archived" under the sessions, opening the Archived screen; nothing while none are.
struct ArchivedSidebarRow: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme

  var body: some View {
    let count = store.archivedSessions.count
    if count > 0 || model.route == .archivedSessions {
      SidebarRow(selected: model.route == .archivedSessions) { model.navigate(.archivedSessions) } content: {
        Label("\(count) archived", systemImage: Icon.archive)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
          .padding(.vertical, 3)
      }
      .help("Show archived sessions")
    }
  }
}

/// Snooze › Custom's day and time picker, or the status note, in a sheet.
private struct SessionTriageSheets: ViewModifier {
  @Environment(DesktopModel.self) private var model

  func body(content: Content) -> some View {
    content.sessionTriageSheet(Binding(get: { model.triageSheet }, set: { model.triageSheet = $0 }))
  }
}

extension View {
  func sessionTriageSheets() -> some View { modifier(SessionTriageSheets()) }
}
