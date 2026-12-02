import ArgusCore
import ArgusUI
import SwiftUI

/// The automation's pages down the left: Overview, then a row per settings
/// section with what it's set to now. Each row is a route.
struct AutomationSourceList: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  let automation: RemoteAutomation
  let section: AutomationSection?
  let draft: RemoteAutomationDetail
  let loaded: Bool

  var body: some View {
    SourceListRow(
      title: "Overview", systemImage: "chart.bar.doc.horizontal", summary: overviewSummary, selected: section == nil
    ) { model.navigate(.automation(id: automation.id, runId: nil)) }
    SourceListHeader("Settings")
    ForEach(sections, id: \.self) { item in
      SourceListRow(
        title: item.title, systemImage: item.systemImage, summary: loaded ? summary(item) : nil,
        selected: section == item, warning: loaded && warns(item)
      ) { model.navigate(.automationSection(id: automation.id, section: item)) }
    }
  }

  /// Reporting needs Slack; the run-start page a host new enough to have it.
  private var sections: [AutomationSection] {
    AutomationSection.allCases.filter { item in
      switch item {
      case .reporting: host.slackConfigured || draft.reportSlackChannel != nil || section == .reporting
      case .start: draft.precheckCommand != nil || draft.continueConversation != nil || section == .start
      default: true
      }
    }
  }

  private var overviewSummary: String {
    let runs = AutomationText.plural(store.runs(for: automation.id).count, "run")
    return "\(automation.enabled ? "On" : "Paused") · \(runs)"
  }

  private func warns(_ item: AutomationSection) -> Bool {
    switch item {
    case .general: draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    case .trigger: !draft.hasValidTrigger
    case .playbook: draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    default: false
    }
  }

  private func summary(_ item: AutomationSection) -> String {
    switch item {
    case .general: return draft.description.isEmpty ? draft.name : draft.description
    case .trigger: return AutomationSummary.trigger(draft)
    case .playbook: return AutomationSummary.firstLine(draft.playbook) ?? "Empty"
    case .projects:
      return AutomationSummary.names(draft.repoRoots.map { root in
        host.projects.first { $0.repoRoot == root }?.name ?? URL(fileURLWithPath: root).lastPathComponent
      })
    case .sources:
      return AutomationSummary.names(draft.sourceIds.map { id in store.sources.first { $0.id == id }?.label ?? id })
    case .autonomy: return draft.autonomy?.label ?? "Inherit"
    case .model:
      let runner = draft.runner.flatMap { id in store.runners.first { $0.id == id }?.displayName }
      return [runner ?? "Default runner", draft.model.flatMap { $0 == "default" ? nil : $0 }]
        .compactMap(\.self).joined(separator: " · ")
    case .reporting: return draft.reportSlackChannel.map { "#\($0.name)" } ?? "Off"
    case .start:
      let precheck = !(draft.precheckCommand ?? "").isEmpty
      let carries = draft.continueConversation == true
      if precheck && carries { return "Precheck, continues conversation" }
      if precheck { return "Precheck" }
      return carries ? "Continues conversation" : "Starts fresh"
    case .memory:
      return store.memoriesById[automation.id].map(AutomationSummary.memories) ?? ""
    }
  }
}

extension AutomationSection {
  var title: String {
    switch self {
    case .general: "General"
    case .trigger: "Trigger"
    case .playbook: "Playbook"
    case .projects: "Projects"
    case .sources: "Signal Sources"
    case .autonomy: "Autonomy"
    case .model: "Runner and Model"
    case .reporting: "Reporting"
    case .start: "Before Each Run"
    case .memory: "Memory"
    }
  }

  var systemImage: String {
    switch self {
    case .general: "info.circle"
    case .trigger: "bolt"
    case .playbook: "doc.text"
    case .projects: "folder"
    case .sources: "dot.radiowaves.left.and.right"
    case .autonomy: "gauge.with.dots.needle.33percent"
    case .model: "cpu"
    case .reporting: "paperplane"
    case .start: "checklist"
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
