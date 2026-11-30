import ArgusKit

extension AutomationsStore {
  /// The automations that aren't a teammate's duty: duties live on their teammate's page.
  public var standaloneAutomations: [RemoteAutomation] {
    automations.filter { $0.teammateId == nil }
  }

  /// Runs, minus those of a teammate's duty.
  public var standaloneRuns: [RemoteAutomationRun] {
    let duties = Set(automations.lazy.filter { $0.teammateId != nil }.map(\.id))
    return duties.isEmpty ? runs : runs.filter { !duties.contains($0.automationId) }
  }
}

extension AutomationsStore {
  /// The Teammates screen's Background automations row: how many, and how many on a clock.
  public var backgroundSummary: String {
    Self.backgroundSummary(standaloneAutomations)
  }

  nonisolated public static func backgroundSummary(_ automations: [RemoteAutomation]) -> String {
    guard !automations.isEmpty else { return "Playbooks on a clock, no teammate needed" }
    let scheduled = automations.count { $0.triggerKind == .schedule }
    if scheduled == automations.count { return "\(scheduled) on a schedule" }
    let total = "\(automations.count) automation\(automations.count == 1 ? "" : "s")"
    return scheduled == 0 ? total : "\(total), \(scheduled) on a schedule"
  }
}
