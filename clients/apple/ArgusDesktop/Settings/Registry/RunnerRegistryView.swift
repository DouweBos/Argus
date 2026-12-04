import ArgusCore
import ArgusUI
import SwiftUI

/// Every agent in the ACP Registry, added ones first, to add as a runner, update or remove.
struct RunnerRegistryView: View {
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  @State private var query = ""
  @State private var busy: Set<String> = []

  private var sections: RunnerRegistrySections {
    RunnerRegistrySections(store.runnerRegistry?.agents ?? [], query: query)
  }

  var body: some View {
    let sections = sections
    SettingsPage {
      search
      if store.runnerRegistry == nil {
        SettingsGroup { SettingsLoading() }
      } else if sections.isEmpty {
        Text(query.isEmpty ? "The ACP Registry has no agents." : "No agents match \u{201C}\(query)\u{201D}.")
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textMuted)
          .padding(.horizontal, 12)
      }
      if !sections.added.isEmpty {
        SettingsGroup("Added") { rows(sections.added) }
      }
      if !sections.available.isEmpty {
        SettingsGroup("Available", footer: footer(sections)) { rows(sections.available) }
      }
    }
    .task { await store.loadRunnerRegistry() }
    .task(id: RunnerRegistrySections.isInstalling(store.runnerRegistry)) {
      while RunnerRegistrySections.isInstalling(store.runnerRegistry), !Task.isCancelled {
        try? await Task.sleep(for: .seconds(2))
        await store.loadRunnerRegistry()
      }
    }
  }

  private var search: some View {
    HStack(spacing: 8) {
      ChromeSearchField("Search agents", text: $query)
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .background(theme.surface, in: .rect(cornerRadius: theme.radiusSmall + 2))
        .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall + 2).strokeBorder(theme.border))
      SettingsHeaderButton("Refresh", systemImage: "arrow.clockwise") {
        Task { await store.loadRunnerRegistry(refresh: true) }
      }
      .help("Fetch the latest list from the ACP Registry")
    }
  }

  private func rows(_ agents: [ArgusProtocol.RunnerRegistryAgent]) -> some View {
    ForEach(agents) { agent in
      RunnerRegistryRow(agent: agent, busy: busy.contains(agent.id)) { action in
        busy.insert(agent.id)
        Task {
          await store.perform(action, on: agent)
          busy.remove(agent.id)
        }
      }
    }
  }

  private func footer(_ sections: RunnerRegistrySections) -> String {
    var parts = [
      "Agents from the Agent Client Protocol registry are third-party code: each runs on this Mac with your "
        + "permissions. Binaries download to ~/.argus/tools and are checked against the registry's checksum "
        + "when it gives one."
    ]
    if sections.builtInCount > 0 {
      parts.append("\(sections.builtInCount) more are built in to Argus already.")
    }
    if store.runnerRegistry?.offline == true {
      parts.append("Showing the saved list; the ACP Registry couldn't be reached.")
    }
    return parts.joined(separator: " ")
  }
}

/// The LLM tab's group: agents added from the registry, and the way to add more.
struct RunnerRegistrySection: View {
  @Environment(HostStore.self) private var store
  @State private var browsing = false
  @State private var busy: Set<String> = []

  private var added: [ArgusProtocol.RunnerRegistryAgent] {
    RunnerRegistrySections(store.runnerRegistry?.agents ?? []).added
  }

  var body: some View {
    SettingsGroup(
      "ACP Registry",
      footer: "Add any agent from the Agent Client Protocol registry as a runner: Amp, Cline, Devin, Junie, "
        + "Kilo, Pi and dozens more. Each shows its license and source before you add it."
    ) {
      if store.runnerRegistry == nil {
        SettingsLoading()
      } else if added.isEmpty {
        Text("No agents added from the registry yet.").foregroundStyle(.secondary)
      }
      ForEach(added) { agent in
        RunnerRegistryRow(agent: agent, busy: busy.contains(agent.id)) { action in
          busy.insert(agent.id)
          Task {
            await store.perform(action, on: agent)
            busy.remove(agent.id)
          }
        }
      }
    } accessory: {
      SettingsHeaderButton("Add from Registry", systemImage: "plus") { browsing = true }
    }
    .task { await store.loadRunnerRegistry() }
    .argusSheet(isPresented: $browsing) {
      NavigationStack {
        RunnerRegistryView()
          .navigationTitle("ACP Registry")
          .toolbar {
            ToolbarItem(placement: .confirmationAction) {
              Button("Done") { browsing = false }
            }
          }
      }
      .frame(minWidth: 640, idealWidth: 720, minHeight: 560, idealHeight: 720)
    }
  }
}
