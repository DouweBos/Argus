import ArgusCore
import ArgusUI
import SwiftUI

/// `/automations/:id`: what it does and whether it's working — header, status
/// line, run strip, track record, memory and every run. Its settings are the other pages.
struct AutomationOverviewPage: View {
  @Environment(DesktopModel.self) private var model
  @Environment(AutomationsStore.self) private var store
  let automation: RemoteAutomation
  /// The saved configuration; nil while it loads.
  let detail: RemoteAutomationDetail?

  static let maxWidth: CGFloat = 880

  var body: some View {
    let runs = store.runs(for: automation.id)
    ScrollView {
      VStack(alignment: .leading, spacing: 28) {
        if let error = store.error { Banner(text: error, tone: .danger) }
        AutomationOverviewHeader(automation: automation, detail: detail, runs: runs)
        if detail == nil {
          ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(.vertical, 24)
        } else if runs.isEmpty, let detail {
          AutomationFirstRunCard(automationId: automation.id, detail: detail)
        } else {
          AutomationRunStrip(runs: runs) { id in
            MacTelemetry.capture(.automationOverviewUsed(action: .stripRun, page: nil))
            model.navigate(.automation(id: automation.id, runId: id))
          }
          if let funnel = TrackRecordFunnel(store.calibrationById[automation.id]) {
            OverviewSection("Track record") {
              TrackRecordFunnelView(funnel) {
                MacTelemetry.capture(.automationOverviewUsed(action: .showAll, page: nil))
                model.navigate(.inbox(InboxFilter(automationId: automation.id)))
              }
            }
          }
          OverviewMemories(automationId: automation.id)
          AutomationRunsSection(automationId: automation.id, runs: runs)
        }
      }
      .frame(maxWidth: Self.maxWidth, alignment: .leading)
      .padding(.horizontal, 32)
      .padding(.vertical, 28)
      .frame(maxWidth: .infinity)
    }
  }
}

/// A titled block of the Overview: a small header over its content, on the canvas.
struct OverviewSection<Content: View, Accessory: View>: View {
  @Environment(\.theme) private var theme
  let title: String
  let content: Content
  let accessory: Accessory

  init(_ title: String, @ViewBuilder content: () -> Content, @ViewBuilder accessory: () -> Accessory) {
    self.title = title
    self.content = content()
    self.accessory = accessory()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(title)
          .font(.scaled(size: 13, weight: .semibold))
          .foregroundStyle(theme.text)
          .accessibilityAddTraits(.isHeader)
        accessory
        Spacer(minLength: 0)
      }
      content
    }
  }
}

extension OverviewSection where Accessory == EmptyView {
  init(_ title: String, @ViewBuilder content: () -> Content) {
    self.init(title, content: content) { EmptyView() }
  }
}

/// Its count and the three newest, then Show All on the Memory page. Absent with none.
private struct OverviewMemories: View {
  @Environment(\.theme) private var theme
  @Environment(DesktopModel.self) private var model
  @Environment(AutomationsStore.self) private var store
  let automationId: String

  var body: some View {
    let memories = (store.memoriesById[automationId] ?? []).sorted { $0.updatedAt > $1.updatedAt }
    if !memories.isEmpty {
      OverviewSection("Memory") {
        VStack(alignment: .leading, spacing: 8) {
          ForEach(memories.prefix(3)) { memory in
            HStack(alignment: .firstTextBaseline, spacing: 8) {
              Image(systemName: "brain").font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
              Text(memory.name).font(.scaled(size: 13, weight: .medium)).foregroundStyle(theme.text)
              Text(memory.description).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary).lineLimit(1)
            }
          }
          Button("Show All") {
            MacTelemetry.capture(.automationOverviewUsed(action: .showAll, page: nil))
            model.navigate(.automationSection(id: automationId, section: .memory))
          }
          .buttonStyle(.argusPlain)
          .font(.scaled(size: 12, weight: .medium))
          .foregroundStyle(theme.accent)
        }
      } accessory: {
        Text("\(memories.count)").font(.scaled(size: 12)).monospacedDigit().foregroundStyle(theme.textMuted)
      }
    }
  }
}

/// "Runs" with its count, then a row per run, newest first.
private struct AutomationRunsSection: View {
  @Environment(\.theme) private var theme
  @Environment(DesktopModel.self) private var model
  let automationId: String
  let runs: [RemoteAutomationRun]

  var body: some View {
    OverviewSection("Runs") {
      VStack(alignment: .leading, spacing: 0) {
        ForEach(runs) { run in
          if run.id != runs.first?.id { Rectangle().fill(theme.borderSubtle).frame(height: 1).padding(.horizontal, 10) }
          RunHistoryRow(run: run) { model.navigate(.automation(id: automationId, runId: run.id)) }
        }
      }
      .padding(.horizontal, -10)
    } accessory: {
      Text("\(runs.count)").font(.scaled(size: 12)).monospacedDigit().foregroundStyle(theme.textMuted)
    }
  }
}
