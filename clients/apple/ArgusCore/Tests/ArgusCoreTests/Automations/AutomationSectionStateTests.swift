import ArgusKit
import Testing

@testable import ArgusCore

struct AutomationSectionStateTests {
  private static let saved = RemoteAutomationDetail(name: "Triage", playbook: "Read the issues.")

  @Test func onlyThePageThatEditsAFieldIsChanged() {
    var draft = Self.saved
    draft.repoRoots = ["/repo"]
    let changed = AutomationSection.allCases.filter { $0.changed(draft: draft, saved: Self.saved) }
    #expect(changed == [.scope])
  }

  @Test func pickingAnotherTriggerAndBackLeavesScheduleUnchanged() {
    var draft = Self.saved
    draft.triggerKind = .once
    draft.runAt = "2026-12-15T19:00"
    #expect(AutomationSection.anyChanged(draft: draft, saved: Self.saved))
    draft.triggerKind = Self.saved.triggerKind
    #expect(!AutomationSection.anyChanged(draft: draft, saved: Self.saved))
  }

  @Test func precheckBelongsToSchedule() {
    var draft = Self.saved
    draft.precheckCommand = "true"
    #expect(AutomationSection.allCases.filter { $0.changed(draft: draft, saved: Self.saved) } == [.schedule])
  }

  @Test func emptyNameOrPlaybookHoldsUpInstructions() {
    var draft = Self.saved
    draft.playbook = "  \n"
    #expect(AutomationSection.instructions.isInvalid(draft: draft))
    #expect(!AutomationSection.scope.isInvalid(draft: draft))
  }
}
