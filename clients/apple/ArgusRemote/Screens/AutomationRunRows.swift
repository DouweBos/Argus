import ArgusUI
import SwiftUI

/// The Overview's Runs: a header with the count and a row per run, each opening it.
struct AutomationRunsSection: View {
  @Environment(HostStore.self) private var host
  let runs: [RemoteAutomationRun]
  let label: String

  var body: some View {
    SettingsGroup("Runs (\(runs.count))") {
      ForEach(runs) { run in
        AutomationRunRow(run: run, label: label, canAct: host.hasControl)
          .settingsRowFlush()
      }
    }
  }
}

/// One run: how it went, when, what started it, what came of it, how long and
/// what it cost. Cancel shows inline while it runs; Delete is in the context menu only.
struct AutomationRunRow: View {
  @Environment(\.theme) private var theme
  @Environment(AutomationsStore.self) private var store
  let run: RemoteAutomationRun
  let label: String
  let canAct: Bool
  @State private var confirmingDelete = false

  var body: some View {
    HStack(spacing: 10) {
      NavigationLink(value: Route.run(id: run.id, label: label)) { content }
        .buttonStyle(.settingsRow)
      if run.isActive, canAct {
        Button("Cancel") { Task { await store.cancelRun(id: run.id) } }
          .buttonStyle(.bordered)
          .controlSize(.small)
          .padding(.trailing, 14)
      }
    }
    .contextMenu {
      if canAct, !run.isActive {
        Button(role: .destructive) { confirmingDelete = true } label: { Label("Delete", systemImage: Icon.trash) }
      }
    }
    .confirmationDialog("Delete this run?", isPresented: $confirmingDelete) {
      Button("Delete Run", role: .destructive) { Task { await store.deleteRun(id: run.id) } }
      Button("Keep It", role: .cancel) {}
    } message: {
      Text("The run, its report and any proposals it raised are removed. This cannot be undone.")
    }
  }

  private var content: some View {
    HStack(alignment: .top, spacing: 10) {
      outcomeIcon.padding(.top, 2)
      VStack(alignment: .leading, spacing: 3) {
        HStack(spacing: 6) {
          Text(Labels.timeAgo(run.startedAt))
            .font(.scaled(size: 14, weight: .medium))
            .foregroundStyle(theme.text)
          Text(run.triggerLabel ?? run.triggerReason)
            .font(.scaled(size: 13))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(1)
          if let item = run.triggerItem { Badge(label: item) }
        }
        Text(RunOutcome.text(run))
          .font(.scaled(size: 13))
          .foregroundStyle(run.status == .failed ? theme.error : theme.textSecondary)
          .lineLimit(2)
      }
      Spacer(minLength: 6)
      VStack(alignment: .trailing, spacing: 3) {
        Text(Labels.runDuration(run))
        if run.costUsd != nil { Text(Labels.runCost(run)) }
      }
      .font(.scaled(size: 11, design: .monospaced))
      .foregroundStyle(theme.textSecondary)
      if !(run.isActive && canAct) {
        Image(systemName: Icon.chevronRight)
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.textMuted)
          .padding(.top, 3)
      }
    }
    .padding(SettingsLayout.rowPadding)
    .contentShape(.rect)
  }

  @ViewBuilder
  private var outcomeIcon: some View {
    switch run.status {
    case .running, .queued:
      StatusDot(tone: .accent, pulse: true, accessibilityLabel: run.status.label).frame(width: 16, height: 16)
    default:
      Image(systemName: Self.symbol(run.status))
        .font(.scaled(size: 14))
        .foregroundStyle(AutomationRunStrip.color(run.status, theme))
        .frame(width: 16)
        .accessibilityLabel(run.status.label)
    }
  }

  static func symbol(_ status: RemoteAutomationRunStatus) -> String {
    switch status {
    case .succeeded: "checkmark.circle.fill"
    case .failed: "xmark.circle.fill"
    case .skipped: "arrow.uturn.forward.circle"
    case .cancelled: "slash.circle"
    default: "circle"
    }
  }
}
