import ArgusCore
import ArgusUI
import SwiftUI

/// One run in a history list: outcome icon, when, what triggered it, what it
/// came to, how long and what it cost. Cancel shows while it runs; Delete only
/// in the context menu.
struct RunHistoryRow: View {
  @Environment(\.theme) private var theme
  @Environment(AutomationsStore.self) private var store
  let run: RemoteAutomationRun
  /// Replaces what triggered it, e.g. the automation's name in a list across automations.
  var title: String?
  let open: () -> Void
  @State private var confirmingDelete = false
  @State private var hovering = false

  var body: some View {
    HStack(spacing: 12) {
      Button(action: open) {
        HStack(spacing: 12) {
          RunOutcomeIcon(status: run.status)
          VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
              Text(title ?? run.triggerLabel ?? run.triggerReason)
                .font(.scaled(size: 13, weight: run.unreadReport ? .semibold : .medium))
                .foregroundStyle(theme.text)
                .lineLimit(1)
              if let item = run.triggerItem {
                Text(item)
                  .font(.scaled(size: 11, weight: .medium))
                  .monospacedDigit()
                  .foregroundStyle(theme.textSecondary)
                  .padding(.horizontal, 6)
                  .padding(.vertical, 1)
                  .background(theme.bgTertiary, in: Capsule())
                  .lineLimit(1)
              }
              Text(RunRowText.relative(run.startedAt))
                .font(.scaled(size: 12))
                .foregroundStyle(theme.textMuted)
                .help(AutomationText.timestamp(run.startedAt))
            }
            Text(RunOutcome.text(run))
              .font(.scaled(size: 12))
              .foregroundStyle(run.status == .failed ? theme.error : theme.textSecondary)
              .lineLimit(1)
          }
          Spacer(minLength: 8)
          Text(Labels.runDuration(run)).monospacedDigit().foregroundStyle(theme.textSecondary)
          Text(Labels.runCost(run)).monospacedDigit().foregroundStyle(theme.textSecondary)
            .frame(width: 56, alignment: .trailing)
        }
        .font(.scaled(size: 12))
        .contentShape(.rect)
      }
      .buttonStyle(.argusPlain)
      if run.isActive {
        Button("Cancel") { Task { await store.cancelRun(id: run.id) } }
          .controlSize(.small)
      }
    }
    .padding(.horizontal, 10)
    .padding(.vertical, 8)
    .background(hovering ? theme.bgHover.opacity(0.6) : .clear, in: .rect(cornerRadius: 7))
    .onHover { hovering = $0 }
    .contextMenu {
      Button("Open Run", action: open)
      if !run.isActive {
        Divider()
        Button("Delete Run", role: .destructive) { confirmingDelete = true }
      }
    }
    .confirmationDialog("Delete this run?", isPresented: $confirmingDelete) {
      Button("Delete Run", role: .destructive) { Task { await store.deleteRun(id: run.id) } }
      Button("Keep It", role: .cancel) {}
    } message: {
      Text("The run, its report and any proposals it raised are removed. This cannot be undone.")
    }
  }
}

/// A run's outcome as one glyph in its tone.
struct RunOutcomeIcon: View {
  @Environment(\.theme) private var theme
  let status: RemoteAutomationRunStatus

  var body: some View {
    Image(systemName: symbol)
      .font(.scaled(size: 14, weight: .medium))
      .foregroundStyle(AutomationRunStrip.color(status, theme))
      .frame(width: 18)
      .help(status.label)
  }

  private var symbol: String {
    switch status {
    case .succeeded: "checkmark.circle.fill"
    case .failed: "xmark.octagon.fill"
    case .skipped: "minus.circle"
    case .cancelled: "slash.circle"
    case .queued: "clock"
    default: "circle.dotted"
    }
  }
}

enum RunRowText {
  /// "2h ago", "3d ago".
  static func relative(_ millis: Double, now: Date = Date()) -> String {
    let date = Date(timeIntervalSince1970: millis / 1000)
    if now.timeIntervalSince(date) < 60 { return "just now" }
    return date.formatted(.relative(presentation: .numeric, unitsStyle: .narrow))
  }
}

/// What runs carried forward for the next one; each opens in the shared editor.
struct MemoriesSection: View {
  @Environment(AutomationsStore.self) private var store
  let automationId: String
  @State private var open: Selection?

  private struct Selection: Identifiable {
    let memory: RemoteAutomationMemory?
    var id: String { memory?.name ?? "+new" }
  }

  var body: some View {
    let memories = store.memoriesById[automationId] ?? []
    Section {
      if memories.isEmpty {
        Text("Nothing yet. Runs save what they learn here so the next one doesn't start from scratch.")
          .foregroundStyle(.secondary)
      }
      ForEach(memories) { memory in
        Button {
          open = Selection(memory: memory)
        } label: {
          HStack {
            VStack(alignment: .leading, spacing: 2) {
              Text(memory.name).font(.system(.body, design: .monospaced))
              Text(memory.description).font(.scaled(.caption)).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            Badge(label: memory.type.rawValue)
          }
          .contentShape(.rect)
        }
        .buttonStyle(.argusPlain)
      }
    } header: {
      HStack {
        Text("Memories")
        Spacer()
        Button("Add Memory") { open = Selection(memory: nil) }.controlSize(.small)
      }
    }
    .task { await store.loadMemories(automationId: automationId) }
    .argusSheet(item: $open) { selection in
      MemoryEditorSheet(automationId: automationId, memory: selection.memory)
        .frame(minWidth: 560, minHeight: 520)
    }
  }
}
