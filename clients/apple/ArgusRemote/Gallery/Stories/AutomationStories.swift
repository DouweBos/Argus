#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Automations, runs, the inbox, proposals, notifications and usage — the
  /// same ids and fixtures as the Mac gallery's `AutomationStories`.
  enum AutomationStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("automations/list", fixtures: fixtures, setup: loadSessions) { AutomationsView() },
        GalleryStory("automations/list/empty", fixtures: empty) { AutomationsView() },
        GalleryStory("automations/upcoming", fixtures: fixtures) { UpcomingView() },
        GalleryStory("automations/upcoming/empty", fixtures: empty) { UpcomingView() },
        GalleryStory("automations/detail", fixtures: fixtures, setup: loadSessions) {
          AutomationView(automationId: GalleryFixtures.triageId, label: "Triage new GitHub issues")
        },
        GalleryStory("automations/detail/monitor", fixtures: fixtures, setup: monitorSessions) {
          AutomationView(automationId: GalleryFixtures.triageId, label: "Triage new GitHub issues")
        },
        GalleryStory(
          "automations/detail/never-run",
          fixtures: fixtures.merging(GalleryFixtures.automations(detailId: GalleryFixtures.neverRunId)) { _, new in new },
          setup: loadSessions
        ) {
          AutomationView(automationId: GalleryFixtures.neverRunId, label: "Review requested pull requests")
        },
        GalleryStory("automations/detail/settings", screen: false, chrome: false, fixtures: fixtures) {
          SettingsRowsStory()
        },
        GalleryStory("automations/detail/not-found", fixtures: fixtures) {
          AutomationView(automationId: "gone", label: "Automation")
        },
        GalleryStory("automations/editor", fixtures: fixtures) { AutomationEditorView(automationId: nil) },
        section("instructions", .instructions),
        section("schedule", .schedule),
        section("schedule/signal", .schedule, detailId: GalleryFixtures.redCiId),
        section("schedule/webhook", .schedule, detailId: GalleryFixtures.deployHookId),
        following("automations/following", GalleryFixtures.signalFollows),
        following("automations/following/empty", []),
        following("automations/following/monitor", GalleryFixtures.signalFollows, setup: monitor),
        GalleryStory("automations/following/events", fixtures: fixtures) { FollowEventsStory() },
        section("scope", .scope),
        GalleryStory("automations/projects/add", fixtures: fixtures, setup: loadProjects) {
          AddProjectsStory(picked: GalleryFixtures.triageRoots)
        },
        section("behaviour", .behaviour),
        section("memory", .memory),
        GalleryStory("automations/schedule/monitor", fixtures: fixtures, setup: monitor) {
          AutomationSectionView(automationId: GalleryFixtures.triageId, section: .schedule)
        },
        GalleryStory("automations/run-history-row", screen: false, chrome: false, fixtures: fixtures) { RunRowsStory() },
        GalleryStory("automations/run", fixtures: fixtures, setup: loadSessions) {
          RunView(runId: "r-deps-1", label: "Weekly dependency digest")
        },
        GalleryStory(
          "automations/run/skipped", fixtures: GalleryFixtures.automations(runId: "r-triage-4"),
          setup: loadSessions
        ) { RunView(runId: "r-triage-4", label: "Triage new GitHub issues") },
        GalleryStory(
          "automations/run/table", fixtures: GalleryFixtures.automations(runId: GalleryFixtures.reviewRunId),
          setup: loadSessions
        ) { RunView(runId: GalleryFixtures.reviewRunId, label: "PR review reminders") },
        GalleryStory("automations/quick-run", fixtures: fixtures) { QuickRunView() },
        GalleryStory("automations/quick-run/empty", fixtures: empty) { QuickRunView() },
        GalleryStory("automations/describe", fixtures: fixtures) { DescribeAutomationView() },
        GalleryStory("inbox", fixtures: fixtures, setup: loadSessions) { InboxView() },
        GalleryStory("inbox/filtered", fixtures: fixtures, setup: loadSessions) {
          InboxView(filter: InboxFilter(automationId: GalleryFixtures.triageId, project: "Argus"))
        },
        GalleryStory("inbox/filtered-empty", fixtures: fixtures, setup: loadSessions) {
          InboxView(filter: InboxFilter(project: "Grove"))
        },
        GalleryStory("inbox/empty", fixtures: empty) { InboxView() },
        GalleryStory("inbox/proposal", fixtures: fixtures, setup: loadSessions) {
          ProposalView(proposalId: "p-crash")
        },
        GalleryStory("inbox/proposal-copy-command", fixtures: fixtures, setup: loadSessions) {
          ProposalView(proposalId: GalleryFixtures.copyCommandProposalId)
        },
        GalleryStory("inbox/delete-paths") {
          DeletePathsSheet(label: "Delete 35.7 GB", preview: GalleryFixtures.deletePathsPreview, load: {
            GalleryFixtures.deletePathsPreview
          }) {}.sheetSurface()
        },
        GalleryStory("inbox/delete-paths-refused") {
          DeletePathsSheet(label: "Delete 35.7 GB", preview: GalleryFixtures.deletePathsRefused, load: {
            GalleryFixtures.deletePathsRefused
          }) {}.sheetSurface()
        },
        GalleryStory("notifications", setup: { GalleryFixtures.notifications(into: $0.app.notifications) }) {
          WarningsView()
        },
        GalleryStory("notifications/empty", setup: { $0.app.notifications.clear() }) { WarningsView() },
        GalleryStory("usage/limits", fixtures: GalleryFixtures.usage) { HostUsageView() },
        GalleryStory("usage/cost", fixtures: GalleryFixtures.usage) {
          HostUsageView(tab: .constant(.cost), range: .constant(._7d))
        },
        GalleryStory("usage/tokens", fixtures: GalleryFixtures.usage) {
          HostUsageView(tab: .constant(.tokens), range: .constant(._7d))
        },
        GalleryStory("usage/limits-pooled", fixtures: GalleryFixtures.usagePooled) { HostUsageView() },
        GalleryStory("usage/model-detail", fixtures: GalleryFixtures.usage) {
          HostUsageModelView(metric: .cost, key: UsageModelKey(runner: "claude-code", model: "claude-opus-5-5"), range: ._7d)
        },
        GalleryStory("usage/model-detail-unpriced", fixtures: GalleryFixtures.usage) {
          HostUsageModelView(metric: .tokens, key: UsageModelKey(runner: "opencode", model: "qwen3-coder-30b"), range: ._7d)
            .environment(\.usageNavigation, UsageNavigation(openModel: { _, _, _ in }, openPrices: { _ in }, openCountedModels: {}))
        },
        GalleryStory("usage/prices", fixtures: GalleryFixtures.usage) { HostUsagePricesView {} },
        GalleryStory("usage/model-filter", fixtures: GalleryFixtures.usage) { HostUsageModelFilterView() },
        GalleryStory("usage/model-filter-viewing", fixtures: GalleryFixtures.usage) { HostUsageModelFilterView(canEdit: false) },
      ]
    }

    private static var fixtures: [String: String] { GalleryFixtures.teammates() }

    /// One settings page of an automation, as `/automations/:id/:section`.
    private static func section(
      _ id: String, _ section: AutomationSection, detailId: String = GalleryFixtures.triageId
    ) -> GalleryStory {
      let fixtures = GalleryFixtures.teammates().merging(GalleryFixtures.automations(detailId: detailId)) { _, new in new }
      return GalleryStory("automations/\(id)", fixtures: fixtures, setup: loadProjects) {
        AutomationSectionView(automationId: detailId, section: section)
      }
    }

    /// The Schedule page's Following group, as the Mac's `automations/following`; on the
    /// phone it sits below the events, so the story shows it on its own.
    private static func following(
      _ id: String, _ follows: [[String: Any]], setup: @escaping @MainActor (GalleryStage) async -> Void = loadProjects
    ) -> GalleryStory {
      let decoded = try! ProtocolCodec.decoder.decode(
        [RemoteSignalFollow].self, from: Data(GalleryJSON.encode(follows).utf8))
      return GalleryStory(id, fixtures: fixtures, setup: setup) {
        SettingsPage {
          AutomationFollowingGroup(automationId: GalleryFixtures.redCiId, follows: decoded) { _ in }
        }
        .navigationTitle("Schedule")
        .navigationBarTitleDisplayMode(.inline)
      }
    }

    @MainActor
    private static func loadProjects(_ stage: GalleryStage) async {
      await stage.host.refreshProjects()
      await stage.automations.loadSources()
    }

    /// A device without control reads the pages but can't save them.
    @MainActor
    private static func monitor(_ stage: GalleryStage) async {
      stage.host.capabilities = ["monitor"]
      await stage.host.refreshProjects()
    }
    private static var empty: [String: String] { GalleryFixtures.automations(empty: true) }

    @MainActor
    private static func monitorSessions(_ stage: GalleryStage) async {
      stage.host.capabilities = ["monitor"]
      await loadSessions(stage)
    }

    /// The inbox's "on it" group only lists work whose session still exists.
    @MainActor
    private static func loadSessions(_ stage: GalleryStage) async {
      for project in stage.host.projects { await stage.host.loadSessions(repoRoot: project.repoRoot) }
    }
  }

  /// A run of each outcome as the Overview lists them: running with Cancel, a pill for the issue it was for.
  struct RunRowsStory: View {
    @Environment(AutomationsStore.self) private var store

    var body: some View {
      VStack {
        AutomationRunsSection(runs: Self.pick(store.runs), label: "Triage new GitHub issues")
      }
      .padding(16)
      .task { await store.refresh() }
    }

    /// One of each status, and the run fired by a pull request or issue.
    static func pick(_ runs: [RemoteAutomationRun]) -> [RemoteAutomationRun] {
      var seen = Set<RemoteAutomationRunStatus>()
      var picked = runs.filter { seen.insert($0.status).inserted }
      if let item = runs.first(where: { $0.triggerItem != nil }), !picked.contains(where: { $0.id == item.id }) {
        picked.append(item)
      }
      return picked
    }
  }

  /// The Overview's Settings rows with unsaved edits: Scope changed, Instructions left without a playbook.
  struct SettingsRowsStory: View {
    @Environment(AutomationsStore.self) private var store

    var body: some View {
      VStack {
        if let automation = store.automations.first(where: { $0.id == GalleryFixtures.triageId }),
          let saved = store.detailById[GalleryFixtures.triageId]
        {
          AutomationSettingsRows(
            automation: automation, saved: saved, draft: Self.edited(saved),
            memoryCount: store.memoriesById[GalleryFixtures.triageId]?.count)
        }
      }
      .padding(16)
      .task {
        await store.refresh()
        await store.loadDetail(id: GalleryFixtures.triageId)
        await store.loadMemories(automationId: GalleryFixtures.triageId)
      }
    }

    static func edited(_ saved: RemoteAutomationDetail) -> RemoteAutomationDetail {
      var draft = saved
      draft.playbook = ""
      draft.repoRoots = Array(saved.repoRoots.prefix(1))
      return draft
    }
  }

  /// A signal trigger's events, the ones from Following by source, and a daily run.
  struct FollowEventsStory: View {
    @State private var signal = RemoteAutomationSignal(
      on: [.ciFailed, .threadReply, .channelMessage, .prComment], fire: .daily, dailyAt: "09:00")

    var body: some View {
      SettingsPage {
        SettingsGroup("Events", footer: AutomationTriggerText.signalCaption) {
          SignalTriggerFields(signal: $signal, timezone: "Europe/Amsterdam")
        }
      }
      .navigationTitle("Schedule")
      .navigationBarTitleDisplayMode(.inline)
    }
  }

  /// The Add Projects sheet as it opens from a projects page.
  struct AddProjectsStory: View {
    @Environment(HostStore.self) private var host
    let picked: [String]

    var body: some View {
      PhonePickerSheet(
        title: "Add Projects", items: ScopeItems.projects(host.projects, picked: picked).filter { !picked.contains($0.id) },
        emptyTitle: "All added", emptyMessage: "Every one of them is already in scope."
      ) { _ in }
    }
  }
#endif
