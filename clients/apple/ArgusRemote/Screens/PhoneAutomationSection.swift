import ArgusUI
import SwiftUI

/// What the phone says about each settings page: its title, icon and the row on the Overview.
enum PhoneAutomationSection {
  static func title(_ section: AutomationSection) -> String {
    switch section {
    case .instructions: "Instructions"
    case .schedule: "Schedule"
    case .scope: "Scope"
    case .behaviour: "Behaviour"
    case .memory: "Memory"
    }
  }

  static func symbol(_ section: AutomationSection) -> String {
    switch section {
    case .instructions: "doc.text"
    case .schedule: Icon.clock
    case .scope: Icon.folder
    case .behaviour: "gauge.with.dots.needle.33percent"
    case .memory: "brain"
    }
  }

  /// Before Each Run only shows when the computer can run a precheck or carry a conversation over.
  static func hasStart(_ detail: RemoteAutomationDetail) -> Bool {
    detail.precheckCommand != nil || detail.continueConversation != nil
  }

  static func hasSources(_ detail: RemoteAutomationDetail, sources: [RemoteSignalSource]) -> Bool {
    !sources.isEmpty || !detail.sourceIds.isEmpty
  }

  struct Context {
    var automation: RemoteAutomation?
    var projects: [RemoteProject]
    var memoryCount: Int?
  }

  /// The row's trailing value: what the page is set to now, in a few words.
  static func summary(_ section: AutomationSection, _ detail: RemoteAutomationDetail, _ context: Context) -> String? {
    switch section {
    case .instructions:
      let first = detail.playbook.split(whereSeparator: \.isNewline)
        .map { $0.trimmingCharacters(in: .whitespaces).trimmingCharacters(in: CharacterSet(charactersIn: "# ")) }
        .first { !$0.isEmpty }
      return first ?? "Empty"
    case .schedule: return triggerSummary(detail, automation: context.automation)
    case .scope:
      return list(detail.repoRoots.map { root in
        context.projects.first { $0.repoRoot == root }?.name ?? (root as NSString).lastPathComponent
      })
    case .behaviour: return detail.autonomy?.label ?? "Inherit"
    case .memory:
      return context.memoryCount.map { $0 == 0 ? "None" : $0 == 1 ? "1 memory" : "\($0) memories" }
    }
  }

  private static func triggerSummary(_ detail: RemoteAutomationDetail, automation: RemoteAutomation?) -> String {
    switch detail.triggerKind {
    case .signal:
      let events = detail.signal?.on.map(\.label) ?? []
      return events.isEmpty ? "On events" : events.joined(separator: ", ")
    default:
      return automation.map(Labels.triggerLabel) ?? detail.triggerKind.rawValue.capitalized
    }
  }

  /// Two names, then a count of the rest.
  static func list(_ names: [String]) -> String {
    switch names.count {
    case 0: "None"
    case 1, 2: names.joined(separator: ", ")
    default: "\(names[0]), \(names[1]) +\(names.count - 2)"
    }
  }
}
