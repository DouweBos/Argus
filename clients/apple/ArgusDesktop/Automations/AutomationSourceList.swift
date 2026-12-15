import ArgusCore
import ArgusUI
import SwiftUI

/// The automation's pages down the left: Overview, then a row per settings
/// page with what it's set to now, a dot when changed. Each row is a route.
struct AutomationSourceList: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  let automation: RemoteAutomation
  let section: AutomationSection?
  let draft: RemoteAutomationDetail
  /// What the host holds; nil until loaded.
  let saved: RemoteAutomationDetail?

  var body: some View {
    SourceListRow(
      title: "Overview", systemImage: "chart.bar.doc.horizontal", summary: overviewSummary, selected: section == nil
    ) { model.navigate(.automation(id: automation.id, runId: nil)) }
    SourceListHeader("Settings")
    ForEach(AutomationSection.allCases, id: \.self) { item in
      SourceListRow(
        title: item.title, systemImage: item.systemImage, summary: saved != nil ? summary(item) : nil,
        selected: section == item, warning: saved != nil && item.isInvalid(draft: draft), mark: mark(item)
      ) { model.navigate(.automationSection(id: automation.id, section: item)) }
    }
  }

  private func mark(_ item: AutomationSection) -> SourceListRow.Mark? {
    guard let saved else { return nil }
    if item.isInvalid(draft: draft) { return .invalid }
    return item.changed(draft: draft, saved: saved) ? .changed : nil
  }

  private var overviewSummary: String {
    let runs = AutomationText.plural(store.runs(for: automation.id).count, "run")
    return "\(automation.enabled ? "On" : "Paused") · \(runs)"
  }

  private func summary(_ item: AutomationSection) -> String {
    switch item {
    case .instructions: return AutomationSummary.firstLine(draft.playbook) ?? "Empty"
    case .schedule: return AutomationSummary.trigger(draft)
    case .scope:
      return AutomationSummary.names(draft.repoRoots.map { root in
        host.projects.first { $0.repoRoot == root }?.name ?? URL(fileURLWithPath: root).lastPathComponent
      })
    case .behaviour: return draft.autonomy?.label ?? "Inherit"
    case .memory:
      return store.memoriesById[automation.id].map(AutomationSummary.memories) ?? ""
    }
  }
}

extension AutomationSection {
  var title: String {
    switch self {
    case .instructions: "Instructions"
    case .schedule: "Schedule"
    case .scope: "Scope"
    case .behaviour: "Behaviour"
    case .memory: "Memory"
    }
  }

  var systemImage: String {
    switch self {
    case .instructions: "doc.text"
    case .schedule: "clock"
    case .scope: "folder"
    case .behaviour: "gauge.with.dots.needle.33percent"
    case .memory: "brain"
    }
  }
}

/// The one-line values the source lists show.
enum AutomationSummary {
  /// "Argus, conductor", or "Argus, conductor +3"; "None" when empty.
  static func names(_ names: [String], limit: Int = 2) -> String {
    guard !names.isEmpty else { return "None" }
    let shown = names.prefix(limit).joined(separator: ", ")
    return names.count > limit ? "\(shown) +\(names.count - limit)" : shown
  }

  static func memories(_ list: [some Any]) -> String {
    list.count == 1 ? "1 memory" : "\(list.count) memories"
  }

  /// The first line with words in it, without markdown heading marks.
  static func firstLine(_ text: String) -> String? {
    text.split(whereSeparator: \.isNewline)
      .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "#>-* ").union(.whitespaces)) }
      .first { !$0.isEmpty }
  }

  static func trigger(_ draft: RemoteAutomationDetail) -> String {
    switch draft.triggerKind {
    case .schedule: return draft.cron.map { Labels.cronLabel($0, timezone: draft.timezone) } ?? "Schedule"
    case .once: return draft.runAt.flatMap { Labels.onceLabel($0, timezone: draft.timezone) } ?? "Once"
    case .manual: return "Manual"
    case .webhook: return "On webhook"
    case .slack: return draft.slackChannel.map { "Slack, #\($0.name)" } ?? "Slack"
    case .signal:
      let events = draft.signal?.on ?? []
      return events.count == 1 ? events[0].label : "On \(AutomationText.plural(events.count, "event"))"
    }
  }
}
