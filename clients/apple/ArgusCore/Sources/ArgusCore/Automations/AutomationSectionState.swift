import ArgusKit
import Foundation

/// Whether a settings page has unsaved changes or can't be saved, for its row's dot or warning.
extension AutomationSection {
  /// True when the draft differs from what's saved in a field this page edits.
  public func changed(draft: RemoteAutomationDetail, saved: RemoteAutomationDetail) -> Bool {
    switch self {
    case .instructions:
      draft.name != saved.name || draft.description != saved.description || draft.playbook != saved.playbook
        || draft.extraInstructions != saved.extraInstructions
    case .schedule:
      draft.triggerKind != saved.triggerKind || Self.triggerFields(draft) != Self.triggerFields(saved)
        || draft.precheckCommand != saved.precheckCommand
        || draft.precheckTimeoutSeconds != saved.precheckTimeoutSeconds
        || draft.continueConversation != saved.continueConversation
    case .scope:
      draft.repoRoots != saved.repoRoots || draft.sourceIds != saved.sourceIds
    case .behaviour:
      draft.autonomy != saved.autonomy || draft.guardrails != saved.guardrails || draft.runner != saved.runner
        || draft.model != saved.model || draft.claudeAccountId != saved.claudeAccountId
        || draft.reportSlackChannel != saved.reportSlackChannel
    case .memory:
      false
    }
  }

  /// True when any page has unsaved changes: what Save Changes appears for.
  public static func anyChanged(draft: RemoteAutomationDetail, saved: RemoteAutomationDetail) -> Bool {
    allCases.contains { $0.changed(draft: draft, saved: saved) }
  }

  /// Only what the chosen trigger saves, so picking another kind and back leaves Schedule unchanged.
  private static func triggerFields(_ d: RemoteAutomationDetail) -> [AnyHashable?] {
    switch d.triggerKind {
    case .schedule: [d.cron, d.timezone, d.catchUp]
    case .once: [d.runAt, d.timezone, d.catchUp]
    case .signal: [d.signal]
    case .webhook: [d.webhook?.fire, d.webhook?.maxRunsPerHour]
    case .slack: [d.slackChannel, d.slackMatch, d.slackText]
    case .manual: []
    }
  }

  /// An empty name or playbook holds up Instructions; a trigger that can't fire holds up Schedule.
  public func isInvalid(draft: RemoteAutomationDetail) -> Bool {
    switch self {
    case .instructions:
      draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        || draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    case .schedule: !draft.hasValidTrigger
    case .scope, .behaviour, .memory: false
    }
  }
}
