#if DEBUG
  import ArgusCore
  import ArgusUI
  import SwiftUI

  /// Automations, runs, the inbox, proposals, notifications and usage — the
  /// same ids and fixtures as the iOS gallery's `AutomationStories`.
  enum AutomationStories {
    private static let screen = CGSize(width: 1000, height: 900)
    /// An automation's settings: the source list beside one page.
    private static let page = CGSize(width: 1100, height: 900)

    static var all: [GalleryStory] {
      [
        GalleryStory(
          "automations/list", size: CGSize(width: 1100, height: 560), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { AutomationsScreen() },
        GalleryStory(
          "automations/list/empty", size: CGSize(width: 1000, height: 560), chrome: true,
          fixtures: GalleryFixtures.automations(empty: true), setup: attachModel
        ) { AutomationsScreen() },
        GalleryStory(
          "automations/upcoming", size: CGSize(width: 1100, height: 640), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { UpcomingScreen() },
        GalleryStory(
          "automations/upcoming/empty", size: CGSize(width: 1000, height: 480), chrome: true,
          fixtures: GalleryFixtures.automations(empty: true), setup: attachModel
        ) { UpcomingScreen() },
        GalleryStory(
          "automations/detail", size: page, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil) },
        GalleryStory(
          "automations/general", size: page, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .general) },
        GalleryStory(
          "automations/trigger", size: page, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .trigger) },
        // Same ids as the iOS editor's event-trigger stories.
        GalleryStory(
          "automations/editor/signal", size: CGSize(width: 1100, height: 1100), chrome: true,
          fixtures: GalleryFixtures.automations(detailId: GalleryFixtures.redCiId).merging(GalleryFixtures.teammates()) { a, _ in a }, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.redCiId, runId: nil, section: .trigger) },
        // The section on its own: below the events, it sits under the fold of the page.
        GalleryStory(
          "automations/following", size: CGSize(width: 820, height: 640), fixtures: following(GalleryFixtures.signalFollows),
          setup: attachModel
        ) { FollowingForm(follows: GalleryFixtures.signalFollows) },
        GalleryStory(
          "automations/following/empty", size: CGSize(width: 820, height: 260), fixtures: following([]),
          setup: attachModel
        ) { FollowingForm(follows: []) },
        GalleryStory(
          "automations/following/events", size: CGSize(width: 1100, height: 2200), chrome: true,
          fixtures: following(GalleryFixtures.signalFollows), setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.redCiId, runId: nil, section: .trigger) },
        GalleryStory(
          "automations/editor/webhook", size: page, chrome: true,
          fixtures: GalleryFixtures.automations(detailId: GalleryFixtures.deployHookId).merging(GalleryFixtures.teammates()) { a, _ in a }, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.deployHookId, runId: nil, section: .trigger) },
        GalleryStory(
          "automations/playbook", size: page, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .playbook) },
        GalleryStory(
          "automations/projects", size: page, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .projects) },
        GalleryStory("automations/projects/add", size: CGSize(width: 480, height: 560), fixtures: fixtures) {
          AddProjectsPreview()
        },
        GalleryStory(
          "automations/sources", size: CGSize(width: 1100, height: 640), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .sources) },
        GalleryStory(
          "automations/autonomy", size: CGSize(width: 1100, height: 1100), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .autonomy) },
        GalleryStory(
          "automations/model", size: CGSize(width: 1100, height: 640), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .model) },
        GalleryStory(
          "automations/memory", size: CGSize(width: 1100, height: 640), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: nil, section: .memory) },
        GalleryStory(
          "automations/run", size: screen, chrome: true, fixtures: fixtures, setup: attachModel
        ) { AutomationScreen(automationId: "deps", runId: "r-deps-1") },
        GalleryStory(
          "automations/run/skipped", size: CGSize(width: 1000, height: 700), chrome: true,
          fixtures: GalleryFixtures.automations(runId: "r-triage-4"),
          setup: attachModel
        ) { AutomationScreen(automationId: GalleryFixtures.triageId, runId: "r-triage-4") },
        GalleryStory(
          "automations/run/table", size: CGSize(width: 1000, height: 820), chrome: true,
          fixtures: GalleryFixtures.automations(runId: GalleryFixtures.reviewRunId), setup: attachModel
        ) { AutomationScreen(automationId: "reviews", runId: GalleryFixtures.reviewRunId) },
        GalleryStory(
          "automations/quick-run", size: CGSize(width: 1000, height: 1000), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { QuickRunScreen(runId: nil) },
        GalleryStory(
          "automations/quick-run/empty", size: screen, chrome: true,
          fixtures: GalleryFixtures.automations(empty: true), setup: attachModel
        ) { QuickRunScreen(runId: nil) },
        GalleryStory("automations/describe", size: CGSize(width: 620, height: 0), fixtures: fixtures) {
          DescribeAutomationSheet()
        },
        GalleryStory("automations/project-scope", size: CGSize(width: 640, height: 340), fixtures: fixtures) {
          ScopeForm(picked: ["/Users/dev/Projects/Argus", "/Users/dev/Projects/conductor"])
        },
        GalleryStory("automations/project-scope/empty", size: CGSize(width: 640, height: 260), fixtures: fixtures) {
          ScopeForm(picked: [])
        },
        GalleryStory("automations/editor/precheck", size: CGSize(width: 720, height: 340), fixtures: fixtures) {
          Form {
            RunStartSection(
              draft: .constant(
                RemoteAutomationDetail(
                  precheckCommand: "git fetch -q && [ \"$(git rev-parse HEAD)\" != \"$(git rev-parse @{u})\" ]",
                  precheckTimeoutSeconds: 30, continueConversation: true)))
          }
          .formStyle(.grouped)
        },
        GalleryStory("automations/run-history-row", size: CGSize(width: 720, height: 300), fixtures: fixtures) {
          Form {
            Section("Run history") {
              RunHistoryRow(run: decoded(run("a", status: "running", ago: 1, cost: nil)), title: "Quick run") {}
              RunHistoryRow(run: decoded(run("b", status: "succeeded", ago: 600, cost: 0.42)), title: "Weekly digest") {}
              RunHistoryRow(
                run: decoded(run("c", status: "failed", ago: 3600, cost: 0.08, error: "Usage limit reached")),
                title: "Triage issues") {}
              RunHistoryRow(
                run: decoded(
                  run(
                    "d", status: "skipped", ago: 7200, cost: nil,
                    error: "Skipped — the precheck exited with code 1.\nNo issues opened since the last run.")),
                title: "Triage issues") {}
            }
          }
          .formStyle(.grouped)
        },
        GalleryStory("inbox", size: CGSize(width: 1000, height: 1500), chrome: true, fixtures: fixtures, setup: attachModel) {
          InboxScreen(filter: .all)
        },
        GalleryStory(
          "inbox/filtered", size: CGSize(width: 1000, height: 1100), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { InboxScreen(filter: InboxFilter(automationId: GalleryFixtures.triageId, project: "Argus")) },
        GalleryStory(
          "inbox/filtered-empty", size: CGSize(width: 1000, height: 560), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { InboxScreen(filter: InboxFilter(project: "Grove")) },
        GalleryStory(
          "inbox/empty", size: CGSize(width: 1000, height: 560), chrome: true,
          fixtures: GalleryFixtures.automations(empty: true), setup: attachModel
        ) { InboxScreen(filter: .all) },
        GalleryStory("inbox/proposal", size: screen, chrome: true, fixtures: fixtures, setup: attachModel) {
          ProposalScreen(proposalId: "p-crash")
        },
        GalleryStory(
          "inbox/proposal-copy-command", size: CGSize(width: 1000, height: 640), chrome: true, fixtures: fixtures,
          setup: attachModel
        ) { ProposalScreen(proposalId: GalleryFixtures.copyCommandProposalId) },
        GalleryStory("inbox/delete-paths", size: CGSize(width: 640, height: 460)) {
          DeletePathsSheet(label: "Delete 35.7 GB", preview: GalleryFixtures.deletePathsPreview, load: {
            GalleryFixtures.deletePathsPreview
          }) {}.sheetSurface()
        },
        GalleryStory("inbox/delete-paths-refused", size: CGSize(width: 640, height: 460)) {
          DeletePathsSheet(label: "Delete 35.7 GB", preview: GalleryFixtures.deletePathsRefused, load: {
            GalleryFixtures.deletePathsRefused
          }) {}.sheetSurface()
        },
        GalleryStory(
          "notifications", size: CGSize(width: 900, height: 480), chrome: true,
          setup: { GalleryFixtures.notifications(into: $0.model.notificationsLog) }
        ) { NotificationsScreen() },
        GalleryStory(
          "notifications/empty", size: CGSize(width: 900, height: 480), chrome: true,
          setup: { $0.model.notificationsLog.clear() }
        ) { NotificationsScreen() },
        GalleryStory("usage/limits", size: CGSize(width: 1000, height: 1300), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageScreen(tab: .limits, range: nil)
        },
        GalleryStory("usage/cost", size: CGSize(width: 1000, height: 1300), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageScreen(tab: .cost, range: ._7d)
        },
        GalleryStory("usage/tokens", size: CGSize(width: 1000, height: 1300), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageScreen(tab: .tokens, range: ._7d)
        },
        GalleryStory("usage/limits-pooled", size: CGSize(width: 1000, height: 1300), chrome: true, fixtures: GalleryFixtures.usagePooled) {
          UsageScreen(tab: .limits, range: nil)
        },
        GalleryStory("usage/model-detail", size: CGSize(width: 1000, height: 1100), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageModelScreen(tab: .cost, key: UsageModelKey(runner: "claude-code", model: "claude-opus-5-5"), range: ._7d)
        },
        GalleryStory("usage/model-detail-unpriced", size: CGSize(width: 1000, height: 1100), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageModelScreen(tab: .tokens, key: UsageModelKey(runner: "opencode", model: "qwen3-coder-30b"), range: ._7d)
        },
        GalleryStory("usage/prices", size: CGSize(width: 1000, height: 1300), chrome: true, fixtures: GalleryFixtures.usage) {
          UsagePricesScreen()
        },
        GalleryStory("usage/model-filter", size: CGSize(width: 1000, height: 1000), chrome: true, fixtures: GalleryFixtures.usage) {
          UsageModelsScreen()
        },
      ]
    }

    /// The signal trigger with a Following list, its events and a daily run.
    private static func following(_ follows: [[String: Any]]) -> [String: String] {
      GalleryFixtures.automations(detailId: GalleryFixtures.redCiId, follows: follows)
        .merging(GalleryFixtures.teammates()) { a, _ in a }
    }

    /// The More menu lists teammates to move an automation into.
    private static var fixtures: [String: String] {
      GalleryFixtures.automations().merging(GalleryFixtures.teammates()) { automations, _ in automations }
    }

    /// Some Mac screens read the app model's stores (the inbox, automation
    /// names) rather than the environment's, so they get the fixtures too.
    @MainActor
    private static func attachModel(_ stage: GalleryStage) async {
      let model = stage.model
      await model.store.attach(stage.backend)
      await model.store.refreshProjects()
      for project in model.store.projects { await stage.host.loadSessions(repoRoot: project.repoRoot) }
      model.automations.clear()
      model.inbox.clear()
      await model.automations.refresh()
      await model.inbox.refresh()
      await stage.automations.refresh()
    }

    private static func run(
      _ id: String, status: String, ago: Double, cost: Double?, error: String? = nil
    ) -> [String: Any] {
      var run: [String: Any] = [
        "id": id, "automation_id": "quick", "automation_name": "Quick run", "is_quick": true,
        "status": status, "trigger_reason": "manual",
        "started_at": (Date().timeIntervalSince1970 - ago) * 1000, "unread_report": false,
      ]
      if let cost { run["cost_usd"] = cost }
      if let error { run["error"] = error }
      if status != "running" { run["finished_at"] = Date().timeIntervalSince1970 * 1000 }
      return run
    }

    private static func decoded(_ run: [String: Any]) -> RemoteAutomationRun {
      try! ProtocolCodec.decoder.decode(RemoteAutomationRun.self, from: Data(GalleryJSON.encode(run).utf8))
    }
  }

  /// The Add Projects sheet over a scope with two projects in it already.
  private struct AddProjectsPreview: View {
    @Environment(HostStore.self) private var host

    var body: some View {
      ScopePickerSheet(
        title: "Add Projects",
        items: host.projects.filter { !["Argus", "conductor"].contains($0.name) }.map {
          ScopeItem(id: $0.repoRoot, title: $0.name, subtitle: HostScopedPath.path($0.repoRoot), systemImage: "folder")
        }
      ) { _ in }
      .task { await host.refreshProjects() }
    }
  }

  /// A signal trigger's Following section, as the trigger page shows it below the events.
  private struct FollowingForm: View {
    let follows: [[String: Any]]

    var body: some View {
      Form {
        SignalFollowingSection(
          automationId: GalleryFixtures.redCiId,
          follows: try! ProtocolCodec.decoder.decode(
            [RemoteSignalFollow].self, from: Data(GalleryJSON.encode(follows).utf8))
        ) { _ in }
      }
      .formStyle(.grouped)
    }
  }

  private struct ScopeForm: View {
    @State var picked: [String]

    var body: some View {
      Form {
        ProjectScopeSection(selection: $picked)
      }
      .formStyle(.grouped)
      .toggleStyle(.argusSwitch)
    }
  }
#endif
