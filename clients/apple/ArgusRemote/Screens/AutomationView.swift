import ArgusUI
import SwiftUI

/// An automation's Overview: what it does and whether it's working — the
/// header sentence, its status, the run strip, track record, memory and runs —
/// then its settings pages as rows at the bottom.
///
/// Running, editing and moving it need control: firing one starts an agent on
/// the computer. Without the grant those are absent rather than disabled.
struct AutomationView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(AutomationsStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates

  let automationId: String
  let label: String

  @State private var drafts = AutomationDrafts.shared
  @State private var opened = false
  @State private var duplicating = false
  @State private var moving = false
  @State private var confirmingDelete = false
  @State private var showingDismissals = false

  private var automation: RemoteAutomation? { store.automations.first { $0.id == automationId } }
  private var detail: RemoteAutomationDetail? { store.detailById[automationId] }
  private var runs: [RemoteAutomationRun] { store.runs(for: automationId) }
  private var teammate: ArgusProtocol.Teammate? { automation?.teammateId.flatMap(teammates.teammate) }

  var body: some View {
    Group {
      if let automation {
        SettingsPage { overview(automation) }
      } else if store.loaded {
        EmptyState(icon: Icon.automations, title: "Automation not found") {
          Button("Back to Teammates") {
            router.show(.teammates)
            router.popToRoot()
          }
        }
      } else {
        Loading(label: "Reading the automation")
      }
    }
    .navigationTitle(automation?.name ?? label)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if host.hasControl, let automation { toolbar(automation) }
    }
    .alert("Delete this automation?", isPresented: $confirmingDelete) {
      Button("Cancel", role: .cancel) {}
      Button("Delete", role: .destructive) { delete() }
    } message: {
      Text("Its past runs and reports stay on the computer.")
    }
    .sheet(isPresented: $showingDismissals) { dismissalsSheet }
    .onAppear {
      // A fresh visit starts from what's saved; coming back from a page keeps its edits.
      if !opened { drafts.discard(automationId) }
      opened = true
    }
    .liveRefresh(enabled: host.connection == .ready) {
      await store.refresh()
      await store.loadDetail(id: automationId)
      await store.loadMemories(automationId: automationId)
      await store.loadCalibrationOverGateway(automationId: automationId)
    }
    .task {
      if automation?.teammateId != nil, !teammates.loaded { await teammates.refresh() }
      await store.loadSources()
      await store.loadRunners()
    }
  }

  @ViewBuilder
  private func overview(_ automation: RemoteAutomation) -> some View {
    if let error = store.error { Banner(text: error, tone: .danger) }
    AutomationOverviewHeader(
      automation: automation, teammate: teammate, sentence: detail.map { sentence($0, tense: .present) },
      open: { openPage($0, from: .sentenceLink) })
    AutomationStatusLineView(
      line: AutomationStatusLine(automation: automation, detail: detail, runs: runs),
      act: statusActionIfAllowed)
    if !store.loaded || detail == nil {
      Loading(label: "Reading its runs")
    } else if runs.isEmpty, let detail {
      AutomationFirstRunCard(
        detail: detail, sentence: sentence(detail, tense: .firstRun),
        running: store.triggering.contains(automationId),
        runNow: firstRunIfAllowed,
        open: { openPage($0, from: .sentenceLink) })
    } else {
      history(automation)
    }
    settings(automation)
  }

  /// The strip, track record and memory when they have something, then every run.
  @ViewBuilder
  private func history(_ automation: RemoteAutomation) -> some View {
    AutomationRunStrip(runs: runs) { id in
      Telemetry.capture(.automationOverviewUsed(action: .stripRun, page: nil))
      router.push(.run(id: id, label: automation.name))
    }
    if let funnel = TrackRecordFunnel(store.calibrationById[automationId]) {
      SettingsGroup("Track Record") {
        TrackRecordFunnelView(funnel) {
          Telemetry.capture(.automationOverviewUsed(action: .showAll, page: nil))
          showingDismissals = true
        }
      }
    }
    if let memories = store.memoriesById[automationId], !memories.isEmpty {
      AutomationMemoryPreview(memories: memories) {
        Telemetry.capture(.automationOverviewUsed(action: .showAll, page: nil))
        router.push(.automationSection(id: automationId, section: .memory))
      }
    }
    AutomationRunsSection(runs: runs, label: automation.name)
  }

  private func sentence(_ detail: RemoteAutomationDetail, tense: AutomationSentence.Tense) -> AutomationSentence {
    AutomationSentence(
      detail, tense: tense,
      projectName: { root in
        host.projects.first { $0.repoRoot == root }?.name ?? URL(fileURLWithPath: root).lastPathComponent
      },
      sourceLabel: { id in store.sources.first { $0.id == id }?.label ?? id })
  }

  // MARK: Settings

  @ViewBuilder
  private func settings(_ automation: RemoteAutomation) -> some View {
    if let detail {
      AutomationSettingsRows(
        automation: automation, saved: detail, draft: drafts.byId[automationId] ?? detail,
        memoryCount: store.memoriesById[automationId]?.count)
    }
  }

  // MARK: Actions

  private func openPage(_ section: AutomationSection, from action: TelemetryEvent.AutomationOverviewAction) {
    Telemetry.capture(.automationOverviewUsed(action: action, page: section))
    router.push(.automationSection(id: automationId, section: section))
  }

  private var statusActionIfAllowed: ((AutomationStatusLine.Action) -> Void)? {
    guard host.hasControl else { return nil }
    return { statusAction($0) }
  }

  private var firstRunIfAllowed: (() -> Void)? {
    guard host.hasControl else { return nil }
    return { runNow(.firstRun) }
  }

  private func statusAction(_ action: AutomationStatusLine.Action) {
    Telemetry.capture(.automationOverviewUsed(action: .statusAction, page: nil))
    switch action {
    case .open(let runId), .openRun(let runId):
      router.push(.run(id: runId, label: automation?.name ?? label))
    case .turnOn:
      Task { await store.setEnabled(id: automationId, enabled: true) }
    }
  }

  private func runNow(_ action: TelemetryEvent.AutomationOverviewAction? = nil) {
    if let action { Telemetry.capture(.automationOverviewUsed(action: action, page: nil)) }
    Task { await store.runNow(automationId: automationId) }
  }

  @ToolbarContentBuilder
  private func toolbar(_ automation: RemoteAutomation) -> some ToolbarContent {
    ToolbarItem(placement: .topBarTrailing) {
      Toggle(
        "Enabled",
        isOn: Binding(
          get: { automation.enabled },
          set: { enabled in Task { await store.setEnabled(id: automationId, enabled: enabled) } })
      )
      .labelsHidden()
      .toggleStyle(.argusSwitch)
      .accessibilityLabel(automation.enabled ? "On" : "Paused")
    }
    ToolbarItem(placement: .topBarTrailing) {
      Button {
        runNow()
      } label: {
        Label("Run Now", systemImage: Icon.play)
      }
      .disabled(store.triggering.contains(automationId) || host.connection != .ready)
    }
    ToolbarItem(placement: .topBarTrailing) {
      AutomationMoreMenu(
        automation: automation, teammate: teammate, busy: duplicating || moving,
        duplicate: duplicate, move: move(into:), delete: { confirmingDelete = true })
    }
  }

  private var dismissalsSheet: some View {
    NavigationStack {
      SettingsPage {
        if let record = store.calibrationById[automationId] {
          SettingsGroup { CalibrationStats(record) }
        }
      }
      .navigationTitle("Track Record")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) { Button("Done") { showingDismissals = false } }
      }
    }
  }

  /// Nil makes a teammate named after it.
  private func move(into teammateId: String?) {
    moving = true
    Task {
      if await teammates.promote(automationId: automationId, into: teammateId) != nil {
        await store.refresh()
      }
      moving = false
    }
  }

  /// Opens the paused copy, ready to be edited for another project.
  private func duplicate() {
    duplicating = true
    Task {
      if let copy = await store.duplicate(id: automationId) {
        let name = store.detailById[copy]?.name ?? label
        router.push(.automation(id: copy, label: name))
      }
      duplicating = false
    }
  }

  private func delete() {
    Task {
      guard await store.delete(id: automationId) else { return }
      router.pop()
    }
  }
}
