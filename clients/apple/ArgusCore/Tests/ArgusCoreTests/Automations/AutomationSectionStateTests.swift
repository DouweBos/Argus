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
