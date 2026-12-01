import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates`: the named agents on this host, listed like conversations —
/// what you last talked about, whether one is busy, and when — then the way
/// to the background automations no teammate runs.
struct TeammatesScreen: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations

  var body: some View {
    // Background automations alone still get the list, so their row stays reachable.
    let phase = store.phase == .empty && !automations.standaloneAutomations.isEmpty ? .content : store.phase
    Group {
      switch phase {
      case .loading: ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      case .failed(let error):
        EmptyState(icon: "exclamationmark.triangle", title: "Teammates unavailable", body: error) {
          Button("Try Again") { Task { await store.refresh() } }
        }
      case .empty: empty
      case .content: table
      }
    }
    .safeAreaInset(edge: .top) {
      if phase.showsContent, let error = store.error {
        Banner(text: error, tone: .danger).padding([.horizontal, .top])
      }
    }
    .navigationTitle("Teammates")
    .navigationSubtitle(AutomationText.plural(store.summaries.count, "teammate"))
    .toolbar {
      ToolbarItemGroup {
        Button { model.navigate(.upcomingRuns) } label: { Label("Upcoming", systemImage: "calendar.badge.clock") }
          .labelStyle(.titleAndIcon)
        Button { model.navigate(.teammateGallery) } label: { Label("New Teammate", systemImage: "plus") }
          .labelStyle(.titleAndIcon)
      }
    }
    .task {
      async let teammates: Void = store.refresh()
      async let background: Void = automations.refresh()
      _ = await (teammates, background)
    }
  }

  private var empty: some View {
    EmptyState(
      icon: Icon.teammates, title: "No teammates yet",
      body:
        "A teammate is an agent with a name, a memory and duties of its own. It runs its duties "
        + "on their triggers, and you can talk to it whenever you like."
    ) {
      Button("New Teammate") { model.navigate(.teammateGallery) }
      Button("Background Automations") { model.navigate(.automations) }
    }
  }

  /// Read like a list of conversations: open one to talk, pause from its menu.
  private var table: some View {
    List {
      ForEach(store.summaries) { summary in
        Button { open(summary.teammate.id) } label: {
          TeammateRow(summary: summary).padding(.vertical, 4).contentShape(.rect)
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel("\(summary.teammate.name), @\(summary.teammate.handle)")
        .contextMenu { menu(summary.teammate) }
      }
      Section {
        Button { model.navigate(.automations) } label: {
          BackgroundAutomationsRow(subtitle: automations.backgroundSummary).padding(.vertical, 4).contentShape(.rect)
        }
        .buttonStyle(.argusPlain)
      }
    }
    .listStyle(.inset)
    .alternatingRowBackgrounds(.disabled)
  }

  @ViewBuilder
  private func menu(_ teammate: TeammatesStore.Teammate) -> some View {
    Button("Open Conversation") { open(teammate.id) }
    Divider()
    Button("Profile") { model.navigate(.teammate(id: teammate.id, page: .profile)) }
    Button("Duties") { model.navigate(.teammate(id: teammate.id, page: .duties)) }
    Button("Memory") { model.navigate(.teammate(id: teammate.id, page: .memory)) }
    Divider()
    Button(teammate.enabled ? "Pause" : "Resume") {
      Task { await store.setEnabled(teammate.id, !teammate.enabled) }
    }
  }

  private func open(_ id: String) {
    model.navigate(.teammate(id: id))
  }
}

/// The Teammates list's last row: the automations no teammate runs, one step deeper.
private struct BackgroundAutomationsRow: View {
  @Environment(\.theme) private var theme
  let subtitle: String

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: Icon.automations)
        .font(.system(size: 17, weight: .medium))
        .foregroundStyle(.secondary)
        .frame(width: 40, height: 40)
        .background(theme.surface, in: .circle)
        .overlay(Circle().strokeBorder(theme.border))
      VStack(alignment: .leading, spacing: 2) {
        Text("Background Automations").fontWeight(.medium)
        Text(subtitle).font(.scaled(.caption)).foregroundStyle(.secondary).lineLimit(1)
      }
      Spacer(minLength: 0)
      Image(systemName: "chevron.right").font(.scaled(.caption)).foregroundStyle(.tertiary)
    }
  }
}
