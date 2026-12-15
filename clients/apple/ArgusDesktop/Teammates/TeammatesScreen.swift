import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates`: the team page. What each teammate is doing, what it last said
/// and when it runs next, as cards on the canvas; then the background
/// automations no teammate runs. See `spec/composites/teammates-list.md`.
struct TeammatesScreen: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations

  var body: some View {
    // Background automations alone still get the page, under a prompt for the first teammate.
    let phase = store.phase == .empty && !background.isEmpty ? .content : store.phase
    Group {
      switch phase {
      case .loading: ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      case .failed(let error):
        EmptyState(icon: "exclamationmark.triangle", title: "Teammates unavailable", body: error) {
          Button("Try Again") { Task { await store.refresh() } }
        }
      case .empty: empty
      case .content: page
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

  private var background: [RemoteAutomation] { TeammatesOverview.background(automations.automations) }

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

  private var page: some View {
    let now = TeammatesOverview.now(store.summaries, automations: automations.automations)
    let background = background
    return ScrollView {
      VStack(alignment: .leading, spacing: 20) {
        if let error = store.error { Banner(text: error, tone: .danger) }
        if !now.isEmpty {
          TeammatesNowStrip(now: now, style: .line) { open($0, now: now) }
        }
        if store.summaries.isEmpty {
          Button { model.navigate(.teammateGallery) } label: { FirstTeammateCard() }
            .buttonStyle(.argusPlain)
        } else {
          CardGrid {
            ForEach(store.summaries) { summary in
              Button { open(summary.teammate.id) } label: {
                TeammateCard(summary: summary, footer: TeammatesOverview.footer(summary, automations: automations.automations))
              }
              .buttonStyle(.argusPlain)
              .accessibilityLabel("\(summary.teammate.name), @\(summary.teammate.handle)")
              .contextMenu { menu(summary.teammate) }
            }
          }
        }
        if !background.isEmpty {
          BackgroundAutomationsSection(
            automations: Array(background.prefix(TeammatesOverview.backgroundLimit)), total: background.count,
            lastRun: { automations.runs(for: $0).first },
            open: { model.navigate(.automation(id: $0.id, runId: nil)) },
            showAll: { model.navigate(.automations) })
        }
      }
      .padding(24)
      .frame(maxWidth: TeammatesLayout.maxWidth, alignment: .leading)
      .frame(maxWidth: .infinity)
    }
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

  private func open(_ part: TeammatesOverview.NowPart, now: TeammatesOverview.Now) {
    MacTelemetry.capture(.teammatesNowOpened(part: part))
    switch part {
    case .working: if let id = now.working.first { open(id) }
    case .reports: model.navigate(.inbox(.all))
    case .upcoming: model.navigate(.upcomingRuns)
    }
  }
}
