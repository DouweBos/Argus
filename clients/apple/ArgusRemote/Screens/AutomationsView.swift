import ArgusUI
import SwiftUI

/// Background automations: the ones no teammate owns, and what they have been
/// doing. Reached from Teammates; duties are listed on their teammate.
struct AutomationsView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(AutomationsStore.self) private var store

  /// Folded so the runs don't push the automations themselves off screen.
  private static let recentRuns = 3
  @State private var showingAllRuns = false

  var body: some View {
    let automations = store.standaloneAutomations
    let runs = store.standaloneRuns
    List {
      if phase.showsContent {
        if let error = store.error {
          Banner(text: error, tone: .danger).listRowBackground(Color.clear)
        }
        Section {
          NavigationLink(value: Route.upcomingRuns) {
            Label("Upcoming", systemImage: Icon.clock)
          }
        }
        if !automations.isEmpty {
          Section {
            ForEach(automations) { automation in
              let latest = store.runs(for: automation.id).first
              NavigationLink(
                value: Route.automation(id: automation.id, label: automation.name)
              ) {
                AutomationRow(automation: automation, lastRun: latest?.status, lastRunAt: latest?.startedAt)
              }
              .swipeActions(edge: .trailing) {
                if host.hasControl, latest?.isActive != true {
                  Button {
                    Task { await store.runNow(automationId: automation.id) }
                  } label: {
                    Label("Run now", systemImage: Icon.play)
                  }
                  .tint(theme.accent)
                  .disabled(store.triggering.contains(automation.id) || host.connection != .ready)
                }
              }
            }
          } header: {
            // Alone on the screen it would only repeat the title.
            if !runs.isEmpty { Text("Automations") }
          }
        }
        if !runs.isEmpty {
          Section("Recent runs") {
            ForEach(showingAllRuns ? runs : Array(runs.prefix(Self.recentRuns))) { run in
              NavigationLink(value: Route.run(id: run.id, label: run.automationName)) {
                RunRow(run: run, showName: true)
              }
            }
            if runs.count > Self.recentRuns {
              Button(showingAllRuns ? "Show fewer" : "See all \(runs.count)") {
                withAnimation { showingAllRuns.toggle() }
              }
            }
          }
        }
      }
    }
    .loadPhase(
      phase, loading: "Reading automations", failedTitle: "Automations unavailable",
      retry: { await store.refresh() }
    ) {
      EmptyState(
        icon: Icon.automations,
        title: "No automations",
        body: "Use + to run a playbook once, or to set one on a schedule.")
    }
    .navigationTitle("Background automations")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if host.hasControl {
        ToolbarItem(placement: .topBarTrailing) {
          Menu {
            NavigationLink(value: Route.quickRun) {
              Label("Quick Run", systemImage: Icon.play)
            }
            NavigationLink(value: Route.automationEditor(id: nil, label: "New Automation")) {
              Label("New Automation", systemImage: Icon.clock)
            }
            NavigationLink(value: Route.describeAutomation) {
              Label("Describe it", systemImage: Icon.agent)
            }
          } label: {
            Label("New", systemImage: Icon.plus)
          }
        }
      }
    }
    .refreshable { await store.refresh() }
    .liveRefresh(enabled: host.connection == .ready) { await store.refresh() }
  }

  /// Duties don't count: they're listed under their teammate.
  private var phase: LoadPhase {
    let phase = store.phase
    return phase == .content && store.standaloneAutomations.isEmpty && store.standaloneRuns.isEmpty ? .empty : phase
  }
}

/// `/automations/upcoming`: every automation and duty's next run, soonest
/// first, with what each is waiting on.
struct UpcomingView: View {
  @Environment(AutomationsStore.self) private var store

  var body: some View {
    let runs = store.upcoming ?? []
    List {
      ForEach(runs, id: \.automationId) { run in
        NavigationLink(value: Route.automation(id: run.automationId, label: run.name)) {
          UpcomingRunRow(run: run)
        }
      }
    }
    .overlay {
      if store.upcoming == nil {
        Loading(label: "Reading the schedule")
      } else if runs.isEmpty {
        EmptyState(
          icon: Icon.clock, title: "Nothing scheduled",
          body: "Automations and teammate duties on a schedule show up here.")
      }
    }
    .navigationTitle("Upcoming")
    .task { await store.loadUpcoming(viewed: true) }
    .refreshable { await store.loadUpcoming() }
  }
}
