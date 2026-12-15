import ArgusUI
import SwiftUI

/// The Teammates tab's root: the team as cards on the canvas, then the
/// automations that run on their own. One column on a phone, the Mac's grid
/// on an iPad. See `spec/composites/teammates-list.md`.
struct TeammatesView: View {
  @Environment(\.theme) private var theme
  @Environment(\.horizontalSizeClass) private var sizeClass
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations

  var body: some View {
    ScrollView {
      if phase.showsContent { page }
    }
    .background(theme.bg.ignoresSafeArea())
    .loadPhase(
      phase, loading: "Reading teammates", failedTitle: "Teammates unavailable", grouped: false,
      retry: { await refresh() }
    ) {
      EmptyState(
        icon: Icon.teammates, title: "No teammates yet",
        body: "A named agent you can talk to, with its own memory and duties."
      ) {
        if host.hasControl {
          Btn(label: "New Teammate", small: true, icon: Icon.plus) { router.push(.teammateGallery) }.fixedSize()
        }
        Btn(label: "Background Automations", tone: .secondary, small: true) { router.push(.automations) }
          .fixedSize()
      }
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

  private var regular: Bool { sizeClass == .regular }
  private var background: [RemoteAutomation] { TeammatesOverview.background(automations.automations) }

  /// Background automations alone still get the page, under a prompt for the first teammate.
  private var phase: LoadPhase {
    store.phase == .empty && !background.isEmpty ? .content : store.phase
  }

  private var page: some View {
    let now = TeammatesOverview.now(store.summaries, automations: automations.automations)
    let background = background
    return VStack(alignment: .leading, spacing: regular ? 20 : 16) {
      if let error = store.error { Banner(text: error, tone: .danger) }
      if !now.isEmpty {
        TeammatesNowStrip(now: now, style: regular ? .line : .chips) { open($0, now: now) }
      }
      if store.summaries.isEmpty {
        if host.hasControl {
          NavigationLink(value: Route.teammateGallery) { FirstTeammateCard() }.buttonStyle(.argusPlain)
        } else {
          FirstTeammateCard()
        }
      } else {
        CardGrid(maxColumns: regular ? 3 : 1, spacing: regular ? TeammatesLayout.spacing : 12) {
          ForEach(store.summaries) { summary in
            NavigationLink(value: Route.teammate(id: summary.teammate.id, page: .chat(threadId: nil))) {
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
          open: { router.push(.automation(id: $0.id, label: $0.name)) },
          showAll: { router.push(.automations) })
      }
    }
    .padding(regular ? 24 : 16)
    .frame(maxWidth: TeammatesLayout.maxWidth, alignment: .leading)
    .frame(maxWidth: .infinity)
  }

  @ViewBuilder
  private func menu(_ teammate: TeammatesStore.Teammate) -> some View {
    Button { router.push(.teammate(id: teammate.id, page: .chat(threadId: nil))) } label: {
      Label("Open Conversation", systemImage: Icon.chat)
    }
    Divider()
    Button { router.push(.teammate(id: teammate.id, page: .profile)) } label: {
      Label("Profile", systemImage: Icon.person)
    }
    Button { router.push(.teammate(id: teammate.id, page: .duties)) } label: {
      Label("Duties", systemImage: Icon.automations)
    }
    Button { router.push(.teammate(id: teammate.id, page: .memory)) } label: {
      Label("Memory", systemImage: "brain")
    }
    if host.hasControl {
      Divider()
      // Paused stops its duties and surfaces; talking to it directly still works.
      Button {
        Task { await store.setEnabled(teammate.id, !teammate.enabled) }
      } label: {
        teammate.enabled
          ? Label("Pause", systemImage: Icon.playPause) : Label("Resume", systemImage: Icon.play)
      }
      .disabled(host.connection != .ready)
    }
  }

  private func open(_ part: TeammatesOverview.NowPart, now: TeammatesOverview.Now) {
    Telemetry.capture(.teammatesNowOpened(part: part))
    switch part {
    case .working:
      if let id = now.working.first { router.push(.teammate(id: id, page: .chat(threadId: nil))) }
    case .reports: router.open(.inbox, in: .inbox)
    case .upcoming: router.push(.upcomingRuns)
    }
  }

  private func refresh() async {
    await store.refresh()
    await automations.refresh()
  }
}
