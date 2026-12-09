import ArgusCore
import SwiftUI

/// Every agent on the computer, across projects and sessions: the ones
/// working or waiting on you first. The phone's counterpart of `/agents`.
public struct AgentsOverviewList: View {
  /// What a row's long-press menu did, for the app to count.
  public enum MenuAction: Sendable {
    case rename, copyId, shutDown
  }

  @Environment(HostStore.self) private var host
  let open: (RemoteAgentStatus) -> Void
  let menuUsed: (MenuAction) -> Void
  @State private var renaming: RemoteAgentStatus?
  @State private var newTitle = ""
  @State private var stopping: RemoteAgentStatus?

  public init(open: @escaping (RemoteAgentStatus) -> Void, menuUsed: @escaping (MenuAction) -> Void = { _ in }) {
    self.open = open
    self.menuUsed = menuUsed
  }

  private var agents: [RemoteAgentStatus] { host.recentAgentsByActivity }

  public var body: some View {
    let agents = agents
    List {
      if !agents.isEmpty {
        // The large title's subtitle, not a section heading over the rows.
        Text(Self.summary(agents))
          .font(.scaled(.footnote))
          .foregroundStyle(.secondary)
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
        Section {
          ForEach(agents) { agent in
            Button { open(agent) } label: {
              HStack(spacing: 8) {
                AgentRow(
                  name: Labels.agentName(agent), status: agent.status,
                  attention: Labels.awaitingLabel(agent),
                  meta: [agent.projectName, agent.sessionLabel]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "),
                  project: agent.projectName, projectKey: host.repoRoot(ofAgent: agent))
                // It pushes, so it says so the way a NavigationLink would.
                Image(systemName: Icon.chevronRight)
                  .font(.scaled(.footnote).weight(.semibold))
                  .foregroundStyle(.tertiary)
              }
              .contentShape(Rectangle())
            }
            .buttonStyle(.argusPlain)
            .contextMenu { menu(agent) }
          }
        }
      }
    }
    // Over the list, not in it: a row only gets its own height.
    .overlay {
      if agents.isEmpty {
        if host.recentAgentsLoaded {
          EmptyState(icon: Icon.agent, title: "No agents", body: "Start one from a session to see it here.")
        } else {
          Loading(label: "Reading agents").frame(maxHeight: .infinity)
        }
      }
    }
    .alert("Rename agent", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
      TextField("Name", text: $newTitle)
      Button("Rename") {
        if let agent = renaming { Task { await host.renameAgent(agentId: agent.agentId, title: newTitle) } }
        renaming = nil
      }
      Button("Cancel", role: .cancel) { renaming = nil }
    }
    .confirmationDialog(
      "Shut down this agent?", isPresented: Binding(get: { stopping != nil }, set: { if !$0 { stopping = nil } }),
      titleVisibility: .visible
    ) {
      Button("Shut down", role: .destructive) {
        guard let agent = stopping else { return }
        Task {
          await host.stopAgent(agentId: agent.agentId)
          await host.loadRecentAgents()
        }
      }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text(
        stopping?.status == .running
          ? "It stops mid-turn and anything still queued for it is discarded."
          : "Its process ends and anything still queued for it is discarded.")
    }
    .refreshable { await host.loadRecentAgents() }
    // Status events only reach agents this phone is subscribed to, so a list
    // spanning every agent polls to see new ones start and others finish.
    .liveRefresh(enabled: host.connection == .ready, every: .seconds(5)) {
      await host.loadRecentAgents()
    }
  }

  /// Copying needs no grant; renaming and shutting down need control of the computer.
  @ViewBuilder private func menu(_ agent: RemoteAgentStatus) -> some View {
    if host.hasControl {
      Button("Rename", systemImage: Icon.pencil) {
        menuUsed(.rename)
        newTitle = agent.title ?? ""
        renaming = agent
      }
    }
    Button("Copy agent ID", systemImage: Icon.copy) {
      menuUsed(.copyId)
      Clipboard.copy(agent.agentId)
    }
    if host.hasControl, agent.status != .stopped {
      Divider()
      Button("Shut down", systemImage: Icon.stop, role: .destructive) {
        menuUsed(.shutDown)
        stopping = agent
      }
    }
  }

  /// "3 total · 1 running · 2 idle · 0 errored", as the desktop's overview says.
  public static func summary(_ agents: [RemoteAgentStatus]) -> String {
    let count = { (state: RemoteAgentState) in agents.filter { $0.status == state }.count }
    return "\(agents.count) total · \(count(.running)) running · \(count(.idle)) idle · \(count(.error)) errored"
  }
}
