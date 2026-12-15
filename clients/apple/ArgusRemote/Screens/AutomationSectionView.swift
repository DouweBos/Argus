import ArgusUI
import SwiftUI

/// One page of an automation's settings, stacking the groups it holds. Edits
/// go to the automation's draft, kept while its Overview is open, and Save
/// sends the whole draft; it only shows once something changed.
struct AutomationSectionView: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Environment(\.dismiss) private var dismiss

  let automationId: String
  let section: AutomationSection

  @State private var drafts = AutomationDrafts.shared
  @State private var saving = false

  private var saved: RemoteAutomationDetail? { store.detailById[automationId] }
  private var draft: RemoteAutomationDetail? { drafts.byId[automationId] ?? saved }

  private var changed: Bool {
    guard let draft, let saved else { return false }
    return AutomationSection.anyChanged(draft: draft, saved: saved)
  }

  private var invalid: Bool {
    guard let draft else { return true }
    return AutomationSection.allCases.contains { $0.isInvalid(draft: draft) }
  }

  var body: some View {
    Group {
      if let draft {
        page(Binding(get: { draft }, set: { drafts.update(automationId, $0) }))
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
      if host.hasControl, section != .memory, changed {
        ToolbarItem(placement: .confirmationAction) {
          Button(saving ? "Saving" : "Save") { save() }
            .disabled(saving || invalid || host.connection != .ready)
        }
      }
    }
    .task { await load() }
  }

  @ViewBuilder
  private func page(_ draft: Binding<RemoteAutomationDetail>) -> some View {
    switch section {
    case .memory:
      AutomationMemoryPage(automationId: automationId)
    default:
      SettingsPage { groups(draft) }
    }
  }

  @ViewBuilder
  private func groups(_ draft: Binding<RemoteAutomationDetail>) -> some View {
    let detail = draft.wrappedValue
    switch section {
    case .instructions:
      AutomationGeneralPage(draft: draft).disabled(!host.hasControl)
      AutomationPlaybookPage(draft: draft).disabled(!host.hasControl)
    case .schedule:
      let before = saved
      AutomationTriggerPage(draft: draft, rotateWebhook: rotateWebhook) { fresh in
        // Following is saved already; only unsaved edits keep Save lit.
        if let pending = drafts.byId[automationId] {
          drafts.update(automationId, pending.withFollows(from: fresh, saved: before))
        }
      }
      .disabled(!host.hasControl)
      if PhoneAutomationSection.hasStart(detail) {
        AutomationStartPage(draft: draft).disabled(!host.hasControl)
      }
    case .scope:
      AutomationProjectsPage(draft: draft)
      if PhoneAutomationSection.hasSources(detail, sources: store.sources) {
        AutomationSourcesPage(draft: draft)
      }
    case .behaviour:
      AutomationAutonomyPage(draft: draft).disabled(!host.hasControl)
      AutomationModelPage(draft: draft).disabled(!host.hasControl)
      if detail.reportSlackChannel != nil { AutomationReportingPage(draft: detail) }
    case .memory:
      EmptyView()
    }
  }

  private var rotateWebhook: (() async -> RemoteWebhookSecret?)? {
    guard host.hasControl else { return nil }
    return { await store.rotateWebhook(id: automationId) }
  }

  private func load() async {
    if section == .scope { await store.loadSources() }
    if section == .behaviour { await store.loadRunners() }
    await store.loadDetail(id: automationId)
  }

  private func save() {
    guard let draft else { return }
    saving = true
    Task {
      let id = await store.save(id: automationId, input: RemoteAutomationInput(draft))
      if id != nil { _ = await store.loadDetail(id: automationId) }
      saving = false
      guard id != nil else { return }
      drafts.discard(automationId)
      dismiss()
    }
  }
}

/// Unsaved edits to an automation's settings, kept while its Overview is open so
/// leaving a page keeps them and its row on the Overview shows a dot.
@MainActor
@Observable
final class AutomationDrafts {
  static let shared = AutomationDrafts()

  private(set) var byId: [String: RemoteAutomationDetail] = [:]

  func update(_ id: String, _ detail: RemoteAutomationDetail) { byId[id] = detail }
  func discard(_ id: String) { byId[id] = nil }
}
