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
      draft.triggerKind != saved.triggerKind || draft.cron != saved.cron || draft.runAt != saved.runAt
        || draft.timezone != saved.timezone || draft.catchUp != saved.catchUp || draft.signal != saved.signal
        || draft.webhook != saved.webhook || draft.slackChannel != saved.slackChannel
        || draft.slackMatch != saved.slackMatch || draft.slackText != saved.slackText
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
