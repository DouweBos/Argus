import ArgusCore
import ArgusUI
import SwiftUI

/// `/agents`: every agent the host has, across sessions and projects.
struct AgentsOverview: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @State private var selection: Set<String> = []
  /// The agent Rename Agent… is naming, and the name typed so far.
  @State private var renaming: RemoteAgentStatus?
  @State private var newTitle = ""
  /// The clicked column header, remembered across visits; empty keeps most recent activity first.
  @AppStorage(AgentsTableSort.preferenceKey) private var sortPreference = ""

  struct Row: Identifiable {
    let agent: RemoteAgentStatus
    let session: RemoteSession?
    let projectName: String
    var id: String { agent.agentId }

    var agentName: String { Labels.agentName(agent) }
    /// What wants you first, then running, error, idle, stopped: the default order's own ranking.
    var statusRank: Int { Labels.statusRank(agent) }
    var branch: String { session?.branch ?? "" }
    var sessionName: String { session.map { $0.displayName ?? $0.branch } ?? agent.sessionLabel ?? "" }
  }

  private var rows: [Row] {
    let sessions = Dictionary(
      store.sessionsByRepo.values.joined().map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    let projectNames = Dictionary(
      store.projects.map { ($0.repoRoot, $0.name) }, uniquingKeysWith: { a, _ in a })
    let rows = store.recentAgentsByActivity.map { agent in
      let session = sessions[agent.sessionId]
      return Row(
        agent: agent, session: session,
        projectName: session.map {
          projectNames[$0.repoRoot] ?? URL(fileURLWithPath: $0.repoRoot).lastPathComponent
        } ?? agent.projectName ?? "")
    }
    // `sorted(using:)` is stable, so ties keep most recent activity first.
    return sortOrder.wrappedValue.isEmpty ? rows : rows.sorted(using: sortOrder.wrappedValue)
  }

  private var sortOrder: Binding<[KeyPathComparator<Row>]> {
    Binding(
      get: { AgentsTableSort(preference: sortPreference)?.comparators ?? [] },
      set: {
        let sort = AgentsTableSort(comparators: $0)
        // The table can write back the order it already has; only a real change counts.
        guard (sort?.preference ?? "") != sortPreference else { return }
        sortPreference = sort?.preference ?? ""
        if let sort {
          MacTelemetry.capture(
            .agentsTableSorted(column: sort.column, ascending: sort.order == .forward))
        }
      })
  }

  var body: some View {
    let rows = rows
    VStack(alignment: .leading, spacing: 0) {
      OverviewHeader(title: "Agents", summary: AgentsOverviewList.summary(rows.map(\.agent)))
      if rows.isEmpty {
        EmptyState(
          icon: "sparkles", title: "No agents",
          body: "No agents running. Start one from a session to see it here."
        )
      } else {
        // Double-click (or Return) opens the agent.
        // A header click sorts by that column, a second click reverses it.
        Table(rows, selection: $selection, sortOrder: sortOrder) {
          TableColumn("Agent", value: \.agentName, comparator: .localizedStandard) { row in
            // A click opens the agent, as a row click does in the desktop app.
            Button { openAgent(row) } label: {
              HStack(spacing: 8) {
                StatusDot(tone: row.agent.statusTone, pulse: row.agent.status == .running)
                Text(row.agentName).lineLimit(1)
              }
              .contentShape(.rect)
            }
            .buttonStyle(.argusPlain)
          }
          .width(min: 140)
          TableColumn("Status", value: \.statusRank) { row in
            AgentStatusBadge(row.agent)
          }
          .width(min: 110, ideal: 115)
          TableColumn("Branch", value: \.branch, comparator: .localizedStandard) { row in
            Text(row.branch).foregroundStyle(.secondary).lineLimit(1)
          }
          .width(min: 70)
          TableColumn("Session", value: \.sessionName, comparator: .localizedStandard) { row in
            if let session = row.session {
              Button { open(session: session) } label: {
                Text(row.sessionName).lineLimit(1)
              }
              .buttonStyle(.accentLink)
            } else {
              Text(row.agent.sessionLabel ?? "").foregroundStyle(.secondary)
            }
          }
          .width(min: 70)
          TableColumn("Project", value: \.projectName, comparator: .localizedStandard) { row in
            if let session = row.session {
              Button { openProject(session.repoRoot) } label: {
                Text(row.projectName).lineLimit(1)
              }
              .buttonStyle(.accentLink)
            } else {
              Text(row.projectName).foregroundStyle(.secondary)
            }
          }
          .width(min: 70)
        }
        // NSTableView stripes the empty space below the last row too.
        .alternatingRowBackgrounds(.disabled)
        // Right-click acts on the clicked row, or on the selection when the click is inside it.
        .contextMenu(forSelectionType: String.self) { ids in
          rowMenu(rows.filter { ids.contains($0.id) }.map(\.agent))
        } primaryAction: { ids in
          guard let id = ids.first, let row = rows.first(where: { $0.id == id }) else { return }
          openAgent(row)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .navigationTitle("Agents")
    .task { await store.loadRecentAgents() }
    .alert("Rename Agent", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
      TextField("Name", text: $newTitle)
      Button("Rename") {
        if let agent = renaming { model.renameAgent(agent.agentId, to: newTitle) }
        renaming = nil
      }
      Button("Cancel", role: .cancel) { renaming = nil }
    }
  }

  /// Rename and Copy take one agent; Close stops every one still alive, as closing its tab does.
  @ViewBuilder
  private func rowMenu(_ agents: [RemoteAgentStatus]) -> some View {
    if !agents.isEmpty {
      let closable = agents.filter { $0.status != .stopped }
      Button("Rename Agent…") {
        guard let agent = agents.first else { return }
        MacTelemetry.capture(.agentsTableMenuUsed(action: .rename, count: 1))
        newTitle = agent.title ?? ""
        renaming = agent
      }
      .disabled(agents.count != 1)
      Button("Copy Agent ID") {
        guard let agent = agents.first else { return }
        MacTelemetry.capture(.agentsTableMenuUsed(action: .copyId, count: 1))
        Clipboard.copy(agent.agentId)
      }
      .disabled(agents.count != 1)
      Divider()
      Button(closable.count > 1 ? "Close \(closable.count) Agents" : "Close Agent") {
        close(closable)
      }
      .disabled(closable.isEmpty)
    }
  }

  /// Stops the agents (their transcripts are saved first), then rereads the list so they drop off it.
  private func close(_ agents: [RemoteAgentStatus]) {
    MacTelemetry.capture(.agentsTableMenuUsed(action: .close, count: agents.count))
    selection.subtract(agents.map(\.agentId))
    Task {
      for agent in agents { await store.stopAgent(agentId: agent.agentId) }
      await store.loadRecentAgents()
    }
  }

  private func openAgent(_ row: Row) {
    model.navigate(.session(id: row.agent.sessionId, agentId: row.agent.agentId))
  }

  private func open(session: RemoteSession) {
    model.openAgents(session: session.id)
  }

  /// A project opens on its project-root session's agents.
  private func openProject(_ repoRoot: String) {
    guard let root = store.sessionsByRepo[repoRoot]?.first(where: { $0.kind == .projectRoot })
    else { return }
    model.openAgents(session: root.id)
  }
}

/// Title plus the counts line, as the desktop app's overview screens have.
struct OverviewHeader: View {
  let title: String
  let summary: String

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Text(title).font(.scaled(.title2).weight(.semibold))
      Text(summary).foregroundStyle(.secondary)
      Spacer()
    }
    .padding(.horizontal, 20)
    .padding(.vertical, 14)
  }
}
