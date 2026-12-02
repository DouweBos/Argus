import ArgusUI
import SwiftUI

/// The Teammates tab's root: the named agents on this computer, then the
/// automations that run on their own, without a teammate.
struct TeammatesView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations

  var body: some View {
    List {
      if phase.showsContent {
        if let error = store.error {
          Banner(text: error, tone: .danger).listRowBackground(Color.clear)
        }
        Section {
          ForEach(store.summaries) { summary in
            NavigationLink(value: Route.teammate(id: summary.teammate.id, page: .chat(threadId: nil))) {
              TeammateRow(summary: summary)
            }
            .swipeActions(edge: .trailing) {
              if host.hasControl { enableButton(summary.teammate) }
            }
            .contextMenu {
              if host.hasControl { enableButton(summary.teammate) }
              NavigationLink(value: Route.teammate(id: summary.teammate.id, page: .overview)) {
                Label("Settings", systemImage: Icon.gear)
              }
            }
          }
          if store.summaries.isEmpty && store.error == nil { noTeammates }
        }
        Section {
          NavigationLink(value: Route.automations) {
            BackgroundAutomationsRow(summary: automations.backgroundSummary)
          }
        }
      }
    }
    .loadPhase(
      phase, loading: "Reading teammates", failedTitle: "Teammates unavailable",
      retry: { await refresh() }
    ) {
      EmptyView()
    }
    .navigationTitle("Teammates")
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        NavigationLink(value: Route.upcomingRuns) {
          Label("Upcoming", systemImage: Icon.clock)
        }
      }
      if host.hasControl {
        ToolbarItem(placement: .topBarTrailing) {
          NavigationLink(value: Route.teammateGallery) {
            Label("New Teammate", systemImage: Icon.plus)
          }
        }
      }
    }
    .refreshable { await refresh() }
    .liveRefresh(enabled: host.connection == .ready) { await refresh() }
  }

  /// The Background automations row stays reachable with no teammates, or a
  /// computer too old to list them.
  private var phase: LoadPhase {
    store.loaded || automations.loaded ? .content : store.phase
  }

  private var noTeammates: some View {
    HStack(alignment: .top, spacing: 12) {
      RowGlyph(symbol: Icon.teammates)
      VStack(alignment: .leading, spacing: 2) {
        Text("No teammates yet").foregroundStyle(theme.text)
        Text(
          host.hasControl
            ? "A named agent you can talk to, with its own memory and duties. Use + to add one."
            : "A named agent you can talk to, with its own memory and duties."
        )
        .font(.scaled(.footnote)).foregroundStyle(theme.textMuted)
      }
    }
    .padding(.vertical, 2)
  }

  private func refresh() async {
    await store.refresh()
    await automations.refresh()
  }

  /// Paused stops its duties and surfaces; talking to it directly still works.
  private func enableButton(_ teammate: TeammatesStore.Teammate) -> some View {
    Button {
      Task { await store.setEnabled(teammate.id, !teammate.enabled) }
    } label: {
      teammate.enabled
        ? Label("Pause", systemImage: Icon.playPause) : Label("Resume", systemImage: Icon.play)
    }
    .tint(teammate.enabled ? theme.textSecondary : theme.accent)
    .disabled(host.connection != .ready)
  }
}

/// The way to the automations that run without a teammate.
private struct BackgroundAutomationsRow: View {
  let summary: String

  var body: some View {
    HStack(spacing: 12) {
      RowGlyph(symbol: Icon.automations)
      VStack(alignment: .leading, spacing: 2) {
        Text("Background automations").lineLimit(1)
        Text(summary).font(.scaled(.footnote)).foregroundStyle(.secondary).lineLimit(2)
      }
      Spacer(minLength: 6)
    }
  }
}

/// A row's symbol in a tinted circle, sized like `TeammateRow`'s avatar so the titles line up.
private struct RowGlyph: View {
  @Environment(\.theme) private var theme
  let symbol: String

  var body: some View {
    Image(systemName: symbol)
      .font(.scaled(size: 16, weight: .semibold))
      .foregroundStyle(theme.accent)
      .frame(width: 40, height: 40)
      .background(theme.accent.opacity(0.15), in: .circle)
  }
}
