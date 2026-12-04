import ArgusCore
import ArgusUI
import SwiftUI

/// The ACP Registry: every agent it lists, added ones first. With control,
/// add one as a runner on the computer, update or remove it.
struct RunnerRegistryScreen: View {
  @Environment(HostStore.self) private var host
  @State private var query = ""
  @State private var busy: Set<String> = []
  @State private var removing: ArgusProtocol.RunnerRegistryAgent?

  var body: some View {
    let sections = RunnerRegistrySections(host.runnerRegistry?.agents ?? [], query: query)
    List {
      if !sections.added.isEmpty {
        Section("Added") { rows(sections.added) }
      }
      if !sections.available.isEmpty {
        Section {
          rows(sections.available)
        } header: {
          Text("Available")
        } footer: {
          Text(footer(sections))
        }
      }
    }
    .loadPhase(
      LoadPhase(loaded: host.runnerRegistry != nil, error: nil, isEmpty: sections.isEmpty),
      loading: "Reading the registry"
    ) {
      EmptyState(
        icon: Icon.search, title: "No agents",
        body: query.isEmpty ? "The ACP Registry has no agents." : "Nothing matches that search.")
    }
    .screenSearch(text: $query, prompt: "Search agents")
    .autocorrectionDisabled()
    .textInputAutocapitalization(.never)
    .navigationTitle("ACP Registry")
    .navigationBarTitleDisplayMode(.inline)
    .task { await host.loadRunnerRegistry() }
    .refreshable { await host.loadRunnerRegistry(refresh: true) }
    .liveRefresh(enabled: RunnerRegistrySections.isInstalling(host.runnerRegistry), every: .seconds(2)) {
      await host.loadRunnerRegistry()
    }
    .confirmationDialog(
      "Remove \(removing?.name ?? "agent")?", isPresented: .init(get: { removing != nil }, set: { if !$0 { removing = nil } }),
      titleVisibility: .visible
    ) {
      Button("Remove", role: .destructive) {
        if let agent = removing { perform(.remove, on: agent) }
      }
    } message: {
      Text("Its runner goes away on the computer and its downloaded files are deleted.")
    }
  }

  private func rows(_ agents: [ArgusProtocol.RunnerRegistryAgent]) -> some View {
    ForEach(agents) { agent in
      RunnerRegistryAgentRow(agent: agent, canControl: host.hasControl, busy: busy.contains(agent.id)) { action in
        if action == .remove { removing = agent } else { perform(action, on: agent) }
      }
    }
  }

  private func perform(_ action: RunnerRegistryAction, on agent: ArgusProtocol.RunnerRegistryAgent) {
    busy.insert(agent.id)
    Task {
      await host.perform(action, on: agent)
      busy.remove(agent.id)
    }
  }

  private func footer(_ sections: RunnerRegistrySections) -> String {
    var parts = ["Third-party agents: each runs on the computer with its owner's permissions."]
    if sections.builtInCount > 0 { parts.append("\(sections.builtInCount) more are built in to Argus already.") }
    if host.runnerRegistry?.offline == true {
      parts.append("Showing the saved list; the ACP Registry couldn't be reached.")
    }
    return parts.joined(separator: " ")
  }
}

private struct RunnerRegistryAgentRow: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  let agent: ArgusProtocol.RunnerRegistryAgent
  let canControl: Bool
  let busy: Bool
  let perform: (RunnerRegistryAction) -> Void

  var body: some View {
    HStack(alignment: .top, spacing: theme.space) {
      RunnerIcon(agent.mark, size: 20)
        .foregroundStyle(theme.textSecondary)
        .padding(.top, 1)
      VStack(alignment: .leading, spacing: 4) {
        HStack(spacing: 6) {
          Text(agent.name).font(.subheadline.weight(.semibold)).foregroundStyle(theme.text)
          Text(agent.versionLabel).font(.caption.monospacedDigit()).foregroundStyle(theme.textMuted)
        }
        if !agent.description.isEmpty {
          Text(agent.description).font(.footnote).foregroundStyle(theme.textSecondary).lineLimit(2)
        }
        HStack(spacing: 6) {
          if !agent.metaLabel.isEmpty { Text(agent.metaLabel).foregroundStyle(theme.textMuted) }
          if agent.unverified { Badge(label: "Unverified", tone: .warning) }
          if let url = agent.repositoryURL {
            Button("Repository") { openURL(url) }
              .buttonStyle(.borderless)
              .foregroundStyle(theme.accent)
          }
        }
        .font(.caption)
        if let error = agent.error, agent.status == .failed {
          Text(error).font(.caption).foregroundStyle(theme.error)
        }
      }
      Spacer(minLength: 0)
      if canControl { trailing }
    }
    .padding(.vertical, 4)
    .swipeActions {
      if canControl, agent.isAdded, agent.control != .installing {
        Button("Remove", role: .destructive) { perform(.remove) }
      }
    }
  }

  @ViewBuilder private var trailing: some View {
    switch agent.control {
    case .installing:
      ProgressView()
    case .unavailable:
      Text("Not for this computer").font(.caption).foregroundStyle(theme.textMuted)
    case .retry(let action):
      Button("Retry") { perform(action) }.buttonStyle(.bordered).controlSize(.small).disabled(busy)
    case .action(let action):
      Button(action.title, role: action == .remove ? .destructive : nil) { perform(action) }
        .buttonStyle(.bordered).controlSize(.small).disabled(busy)
    }
  }
}
