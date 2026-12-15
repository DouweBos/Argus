import ArgusUI
import SwiftUI

/// One page of an automation's settings. It edits a copy of the automation
/// and saves it whole from the top bar; leaving without saving drops the edits.
struct AutomationSectionView: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Environment(\.dismiss) private var dismiss

  let automationId: String
  let section: AutomationSection

  @State private var draft: RemoteAutomationDetail?
  @State private var saved: RemoteAutomationDetail?
  @State private var saving = false

  private var canSave: Bool {
    guard let draft, host.hasControl, host.connection == .ready, !saving else { return false }
    return draft != saved
      && !draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && !draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && draft.hasValidTrigger
  }

  var body: some View {
    Group {
      if let draft = Binding($draft) {
        page(draft)
      } else {
        Loading(label: "Reading the automation")
      }
    }
    .safeAreaInset(edge: .top) {
      if let error = store.error {
        Banner(text: error, tone: .danger).padding(.horizontal, 16)
      }
    }
    .navigationTitle(PhoneAutomationSection.title(section))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if host.hasControl, PhoneAutomationSection.saves(section) {
        ToolbarItem(placement: .confirmationAction) {
          Button(saving ? "Saving" : "Save") { save() }.disabled(!canSave)
        }
      }
    }
    .task { await load() }
  }

  @ViewBuilder
  private func page(_ draft: Binding<RemoteAutomationDetail>) -> some View {
    switch section {
    case .general: AutomationGeneralPage(draft: draft).disabled(!host.hasControl)
    case .trigger:
      AutomationTriggerPage(draft: draft, rotateWebhook: rotateWebhook) { fresh in
        // Following is saved already; only unsaved edits keep Save lit.
        self.draft = draft.wrappedValue.withFollows(from: fresh, saved: saved)
        saved = fresh
      }
      .disabled(!host.hasControl)
    case .playbook: AutomationPlaybookPage(draft: draft).disabled(!host.hasControl)
    case .projects: AutomationProjectsPage(draft: draft)
    case .sources: AutomationSourcesPage(draft: draft)
    case .autonomy: AutomationAutonomyPage(draft: draft).disabled(!host.hasControl)
    case .model: AutomationModelPage(draft: draft).disabled(!host.hasControl)
    case .reporting: AutomationReportingPage(draft: draft.wrappedValue)
    case .start: AutomationStartPage(draft: draft).disabled(!host.hasControl)
    case .memory: AutomationMemoryPage(automationId: automationId)
    }
  }

  private var rotateWebhook: (() async -> RemoteWebhookSecret?)? {
    guard host.hasControl else { return nil }
    return { await store.rotateWebhook(id: automationId) }
  }

  private func load() async {
    if section == .sources { await store.loadSources() }
    if section == .model { await store.loadRunners() }
    if draft == nil, let cached = store.detailById[automationId] {
      draft = cached
      saved = cached
    }
    // Fresh from the computer, unless the edits already started.
    if let fresh = await store.loadDetail(id: automationId), draft == saved {
      draft = fresh
      saved = fresh
    }
  }

  private func save() {
    guard let draft else { return }
    saving = true
    Task {
      let id = await store.save(id: automationId, input: RemoteAutomationInput(draft))
      saving = false
      guard id != nil else { return }
      saved = draft
      dismiss()
    }
  }
}

/// What the phone says about each settings page: its row on the overview and its title.
enum PhoneAutomationSection {
  static func title(_ section: AutomationSection) -> String {
    switch section {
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

  static func symbol(_ section: AutomationSection) -> String {
    switch section {
    case .general: "info.circle"
    case .trigger: Icon.clock
    case .playbook: "doc.text"
    case .projects: Icon.folder
    case .sources: "antenna.radiowaves.left.and.right"
    case .autonomy: "dial.medium"
    case .model: "cpu"
    case .reporting: "paperplane"
    case .start: "checklist.checked"
    case .memory: "brain"
    }
  }

  /// Memory saves each entry on its own and reporting is changed on the Mac.
  static func saves(_ section: AutomationSection) -> Bool {
    section != .memory && section != .reporting
  }

  /// Pages with nothing to show on this computer stay off the list.
  static func applies(_ section: AutomationSection, _ detail: RemoteAutomationDetail, sources: [RemoteSignalSource])
    -> Bool
  {
    switch section {
    case .sources: !sources.isEmpty || !detail.sourceIds.isEmpty
    case .reporting: detail.reportSlackChannel != nil
    case .start: detail.precheckCommand != nil || detail.continueConversation != nil
    default: true
    }
  }

  struct Context {
    var automation: RemoteAutomation?
    var projects: [RemoteProject]
    var sources: [RemoteSignalSource]
    var runners: [RemoteRunner]
    var memoryCount: Int?
  }

  /// The row's trailing value: the current setting in a few words.
  static func summary(_ section: AutomationSection, _ detail: RemoteAutomationDetail, _ context: Context) -> String? {
    switch section {
    case .general: return nil
    case .trigger: return triggerSummary(detail, automation: context.automation)
    case .playbook:
      let lines = detail.playbook.split(whereSeparator: \.isNewline).count
      return lines == 0 ? "Empty" : "\(lines) \(lines == 1 ? "line" : "lines")"
    case .projects:
      return list(detail.repoRoots.map { root in
        context.projects.first { $0.repoRoot == root }?.name ?? (root as NSString).lastPathComponent
      })
    case .sources:
      return list(detail.sourceIds.map { id in context.sources.first { $0.id == id }?.label ?? id })
    case .autonomy: return detail.autonomy?.label ?? "Inherit"
    case .model:
      let runner = detail.runner.map { id in context.runners.first { $0.id == id }?.displayName ?? id }
      let model = detail.model.flatMap { $0.isEmpty || $0 == "default" ? nil : $0 }
      return [runner ?? "Default", model].compactMap { $0 }.joined(separator: " · ")
    case .reporting: return detail.reportSlackChannel.map { "#\($0.name)" }
    case .start:
      let precheck = !(detail.precheckCommand ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      let carries = detail.continueConversation == true
      return precheck && carries ? "Precheck, continues" : precheck ? "Precheck" : carries ? "Continues" : "Off"
    case .memory: return context.memoryCount.map { $0 == 0 ? "None" : "\($0)" }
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
