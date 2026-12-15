import ArgusCore
import ArgusUI
import SwiftUI

/// The Overview's header: icon tile, name, the sentence of what it does, and
/// the status line with its one action. Name, status and trigger show only here.
struct AutomationOverviewHeader: View {
  @Environment(\.theme) private var theme
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates
  let automation: RemoteAutomation
  let detail: RemoteAutomationDetail?
  let runs: [RemoteAutomationRun]

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(alignment: .top, spacing: 14) {
        tile
        VStack(alignment: .leading, spacing: 6) {
          Text(automation.name)
            .font(.scaled(size: 22, weight: .semibold))
            .foregroundStyle(theme.text)
            .accessibilityAddTraits(.isHeader)
          if let detail {
            AutomationSentenceText(AutomationOverview.sentence(detail, host: host, store: store)) { page in
              MacTelemetry.capture(.automationOverviewUsed(action: .sentenceLink, page: page))
              model.navigate(.automationSection(id: automation.id, section: page))
            }
            .font(.scaled(size: 14))
            .foregroundStyle(theme.textSecondary)
          } else if !automation.description.isEmpty {
            Text(automation.description).font(.scaled(size: 14)).foregroundStyle(theme.textSecondary)
          }
        }
      }
      if detail != nil {
        AutomationStatusRow(automation: automation, detail: detail, runs: runs).padding(.leading, 58)
      }
    }
  }

  /// A duty shows its teammate's face; anything else what starts it.
  @ViewBuilder private var tile: some View {
    if let id = automation.teammateId, let teammate = teammates.teammate(id) {
      TeammateAvatar(teammate: teammate, size: 44)
    } else {
      Image(systemName: automation.triggerKind.systemImage)
        .font(.scaled(size: 18, weight: .medium))
        .foregroundStyle(theme.accent)
        .frame(width: 44, height: 44)
        .background(theme.accentSoft, in: .rect(cornerRadius: 10))
    }
  }
}

/// "Running now · 3m", "Next run tomorrow at 9:00", "Paused", with its one action.
private struct AutomationStatusRow: View {
  @Environment(\.theme) private var theme
  @Environment(DesktopModel.self) private var model
  @Environment(AutomationsStore.self) private var store
  let automation: RemoteAutomation
  let detail: RemoteAutomationDetail?
  let runs: [RemoteAutomationRun]
  @State private var pulsing = false

  var body: some View {
    let line = AutomationStatusLine(automation: automation, detail: detail, runs: runs)
    HStack(spacing: 8) {
      indicator(line)
      Text(line.text)
        .font(.scaled(size: 13, weight: .medium))
        .foregroundStyle(line.isWarning ? theme.warning : theme.text)
        .lineLimit(1)
        .help(hoverText(line) ?? "")
      if let action = line.action {
        Button(title(action)) {
          MacTelemetry.capture(.automationOverviewUsed(action: .statusAction, page: nil))
          perform(action)
        }
        .controlSize(.small)
      }
    }
  }

  @ViewBuilder private func indicator(_ line: AutomationStatusLine) -> some View {
    switch line.state {
    case .running:
      Circle().fill(theme.accent).frame(width: 8, height: 8)
        .opacity(pulsing ? 0.35 : 1)
        .animation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true), value: pulsing)
        .onAppear { pulsing = true }
    case .failed:
      Image(systemName: "exclamationmark.triangle.fill").font(.scaled(size: 12)).foregroundStyle(theme.warning)
    case .paused:
      Image(systemName: "pause.circle").font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
    case .scheduled:
      Image(systemName: "clock").font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
    case .onTrigger:
      Image(systemName: automation.triggerKind.systemImage).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
    }
  }

  /// A schedule's next five runs, on hover.
  private func hoverText(_ line: AutomationStatusLine) -> String? {
    guard case .scheduled = line.state, let preview = detail?.schedulePreviewText(), preview.error == nil else {
      return nil
    }
    return (["Next runs"] + preview.runs.prefix(5)).joined(separator: "\n")
  }

  private func title(_ action: AutomationStatusLine.Action) -> String {
    switch action {
    case .open: "Open"
    case .turnOn: "Turn On"
    case .openRun: "Open Run"
    }
  }

  private func perform(_ action: AutomationStatusLine.Action) {
    switch action {
    case .open(let runId), .openRun(let runId):
      model.navigate(.automation(id: automation.id, runId: runId))
    case .turnOn:
      Task { await store.setEnabled(id: automation.id, enabled: true) }
    }
  }
}

/// Before the first run: what it will do, Run Now, or wait for its trigger.
struct AutomationFirstRunCard: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  let automationId: String
  let detail: RemoteAutomationDetail

  var body: some View {
    let starting = store.triggering.contains(automationId)
    VStack(alignment: .leading, spacing: 14) {
      Label("It hasn't run yet", systemImage: "sparkles")
        .font(.scaled(size: 13, weight: .semibold))
        .foregroundStyle(theme.text)
      Text(AutomationOverview.sentence(detail, tense: .firstRun, host: host, store: store).text)
        .font(.scaled(size: 14))
        .foregroundStyle(theme.textSecondary)
        .fixedSize(horizontal: false, vertical: true)
      HStack(spacing: 12) {
        Button(starting ? "Starting" : "Run Now") {
          MacTelemetry.capture(.automationOverviewUsed(action: .firstRun, page: nil))
          Task { await store.runNow(automationId: automationId) }
        }
        .buttonStyle(.borderedProminent)
        .disabled(starting)
        if let wait = AutomationSentence.waitFor(detail) {
          Text(wait).font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
        }
      }
    }
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.surface, in: .rect(cornerRadius: theme.radius))
    .overlay(RoundedRectangle(cornerRadius: theme.radius).strokeBorder(theme.border))
  }
}

enum AutomationOverview {
  /// The sentence with project and source names as the host and its sources call them.
  @MainActor
  static func sentence(
    _ detail: RemoteAutomationDetail, tense: AutomationSentence.Tense = .present, host: HostStore,
    store: AutomationsStore
  ) -> AutomationSentence {
    AutomationSentence(
      detail, tense: tense,
      projectName: { root in
        host.projects.first { $0.repoRoot == root }?.name ?? URL(fileURLWithPath: root).lastPathComponent
      },
      sourceLabel: { id in store.sources.first { $0.id == id }?.label ?? id })
  }
}
