import ArgusUI
import SwiftUI

/// One automation at a glance: what it is and whether it's on, its track
/// record, a row per settings page, and every time it has run. Each row opens
/// a page that edits just that part.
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

  @State private var duplicating = false
  @State private var moving = false
  @State private var confirmingDelete = false

  private var automation: RemoteAutomation? {
    store.automations.first { $0.id == automationId }
  }

  private var detail: RemoteAutomationDetail? { store.detailById[automationId] }

  var body: some View {
    Group {
      if let automation {
        SettingsPage {
          if let error = store.error { Banner(text: error, tone: .danger) }
          header(automation)
          teammate(automation)
          settings(automation)
          trackRecord
          runs(automation)
        }
      } else {
        Loading(label: "Reading the automation")
      }
    }
    .navigationTitle(automation?.name ?? label)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if host.hasControl, let automation {
        ToolbarItem(placement: .topBarTrailing) { moreMenu(automation) }
      }
    }
    .alert("Delete this automation?", isPresented: $confirmingDelete) {
      Button("Cancel", role: .cancel) {}
      Button("Delete", role: .destructive) { delete() }
    } message: {
      Text("Its past runs and reports stay on the computer.")
    }
    .liveRefresh(enabled: host.connection == .ready) {
      await store.refresh()
      await store.loadDetail(id: automationId)
      await store.loadMemories(automationId: automationId)
      await store.loadCalibrationOverGateway(automationId: automationId)
    }
    .task {
      await store.loadSources()
      await store.loadRunners()
    }
  }

  // MARK: Header

  private func header(_ automation: RemoteAutomation) -> some View {
    SettingsGroup {
      VStack(alignment: .leading, spacing: 6) {
        Text(automation.name)
          .font(.scaled(size: 20, weight: .semibold))
          .foregroundStyle(theme.text)
        if !automation.description.isEmpty {
          Text(automation.description)
            .font(.scaled(size: 14))
            .foregroundStyle(theme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
        }
      }
      .padding(.vertical, 4)
      enabledRow(automation)
      if host.hasControl { runRow }
    }
  }

  @ViewBuilder
  private func enabledRow(_ automation: RemoteAutomation) -> some View {
    let next = automation.enabled ? Labels.until(automation.nextRunAt).map { "Next run \($0)" } : nil
    if host.hasControl {
      // The one dial worth flipping without opening a page.
      SettingsToggleRow(
        "Enabled", description: next ?? (automation.enabled ? nil : "Paused: it only runs when started by hand."),
        isOn: Binding(
          get: { automation.enabled },
          set: { enabled in Task { await store.setEnabled(id: automationId, enabled: enabled) } }))
    } else {
      SettingsRow("Status", description: next) {
        Badge(label: automation.enabled ? "Enabled" : "Paused", tone: automation.enabled ? .success : .muted)
      }
    }
  }

  @ViewBuilder
  private var runRow: some View {
    if let active = store.runs(for: automationId).first(where: \.isActive) {
      PhoneActionRow("Cancel Run", systemImage: Icon.stop, destructive: true) {
        Task { await store.cancelRun(id: active.id) }
      }
    } else {
      let triggering = store.triggering.contains(automationId)
      PhoneActionRow(triggering ? "Starting" : "Run Now", systemImage: Icon.play) {
        Task { await store.runNow(automationId: automationId) }
      }
      .disabled(triggering || host.connection != .ready)
    }
  }

  /// A duty links to its teammate.
  @ViewBuilder
  private func teammate(_ automation: RemoteAutomation) -> some View {
    if let teammateId = automation.teammateId {
      let mate = teammates.teammate(teammateId)
      SettingsGroup {
        NavigationLink(value: Route.teammate(id: teammateId, page: .duties)) {
          SettingsLinkRow(mate?.name ?? "A teammate", value: "Duty") {
            if let mate {
              TeammateAvatar(teammate: mate, size: 24)
            } else {
              SettingsRowIcon(Icon.person)
            }
          }
        }
        .buttonStyle(.settingsRow)
        .settingsRowFlush()
      }
      .task { if mate == nil { await teammates.refresh() } }
    }
  }

  /// How often its proposals were kept versus dismissed: whether to trust it with more autonomy.
  @ViewBuilder
  private var trackRecord: some View {
    if let record = store.calibrationById[automationId], record.sample > 0 {
      SettingsGroup("Track record") { CalibrationStats(record) }
    }
  }

  // MARK: Settings

  @ViewBuilder
  private func settings(_ automation: RemoteAutomation) -> some View {
    if let detail {
      let context = PhoneAutomationSection.Context(
        automation: automation, projects: host.projects, sources: store.sources, runners: store.runners,
        memoryCount: store.memoriesById[automationId]?.count)
      let sections = AutomationSection.allCases.filter {
        PhoneAutomationSection.applies($0, detail, sources: store.sources)
      }
      SettingsGroup("Settings") {
        ForEach(sections, id: \.self) { section in
          NavigationLink(value: Route.automationSection(id: automationId, section: section)) {
            SettingsLinkRow(
              PhoneAutomationSection.title(section), systemImage: PhoneAutomationSection.symbol(section),
              value: PhoneAutomationSection.summary(section, detail, context))
          }
          .buttonStyle(.settingsRow)
          .settingsRowFlush()
        }
      }
    } else {
      SettingsGroup("Settings") { Loading(label: "Reading its settings") }
    }
  }

  // MARK: Runs

  @ViewBuilder
  private func runs(_ automation: RemoteAutomation) -> some View {
    let items = store.runs(for: automationId)
    SettingsGroup(items.isEmpty ? "Runs" : "Runs (\(items.count))") {
      if items.isEmpty {
        PhoneEmptyRow(
          "Never run",
          message: host.hasControl
            ? "Press Run Now to see what it does." : "This device can watch automations but not start them.")
      }
      ForEach(items) { run in
        NavigationLink(value: Route.run(id: run.id, label: automation.name)) {
          HStack(spacing: 8) {
            RunRow(run: run)
            Image(systemName: "chevron.right")
              .font(.scaled(size: 12, weight: .semibold))
              .foregroundStyle(theme.textMuted)
          }
          .padding(SettingsLayout.rowPadding)
          .contentShape(.rect)
        }
        .buttonStyle(.settingsRow)
        .settingsRowFlush()
      }
    }
  }

  // MARK: Actions

  private func moreMenu(_ automation: RemoteAutomation) -> some View {
    Menu {
      Button {
        duplicate()
      } label: {
        Label("Duplicate", systemImage: Icon.copy)
      }
      .disabled(duplicating || host.connection != .ready)
      // A standalone automation becomes a teammate's duty; its memories move with it.
      if automation.teammateId == nil {
        Menu {
          Button {
            move(into: nil)
          } label: {
            Label("New Teammate", systemImage: Icon.plus)
          }
          Section("Teammates") {
            ForEach(teammates.summaries) { summary in
              Button(summary.teammate.name) { move(into: summary.teammate.id) }
            }
          }
        } label: {
          Label("Move to Teammate", systemImage: Icon.person)
        }
        .disabled(moving || host.connection != .ready)
      }
      Divider()
      Button(role: .destructive) {
        confirmingDelete = true
      } label: {
        Label("Delete", systemImage: Icon.trash)
      }
    } label: {
      Label("More", systemImage: Icon.ellipsis)
    }
    .task { if !teammates.loaded { await teammates.refresh() } }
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
