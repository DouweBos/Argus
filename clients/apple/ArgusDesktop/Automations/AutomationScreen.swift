import ArgusCore
import ArgusUI
import SwiftUI

/// `/automations/:automationId[/:section]` — its overview or one settings page
/// beside the list of them; with a run id, that one run.
struct AutomationScreen: View {
  let automationId: String
  let runId: String?
  var section: AutomationSection?

  var body: some View {
    if let runId {
      RunScreen(runId: runId, automationId: automationId).id(runId)
    } else {
      AutomationDetail(automationId: automationId, section: section)
    }
  }
}

/// One draft for every page, so Save covers them all and switching pages keeps edits.
private struct AutomationDetail: View {
  @Environment(DesktopModel.self) private var model
  @Environment(AutomationsStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates
  let automationId: String
  let section: AutomationSection?

  @State private var draft = RemoteAutomationDetail()
  /// What the host holds, so Save only lights up on a real change.
  @State private var saved: RemoteAutomationDetail?
  @State private var saving = false
  @State private var confirmingDelete = false
  @State private var duplicating = false

  private var automation: RemoteAutomation? {
    store.automations.first { $0.id == automationId }
  }

  var body: some View {
    Group {
      if let automation {
        SourceListSplit {
          AutomationSourceList(automation: automation, section: section, draft: draft, loaded: saved != nil)
        } detail: {
          page(automation).id(section)
        }
      } else if store.loaded {
        EmptyState(
          icon: "clock.badge.questionmark", title: "Automation not found",
          body: "It may have been deleted on this host."
        ) {
          Button("Back to Background Automations") { model.navigate(.automations) }
        }
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .navigationTitle(automation?.name ?? "Automation")
    .navigationSubtitle(section?.title ?? "Overview")
    .toolbar { if let automation { toolbar(automation) } }
    .confirmationDialog("Delete this automation?", isPresented: $confirmingDelete) {
      Button("Delete Automation", role: .destructive) { delete() }
    } message: {
      Text("Its schedule stops and it disappears from the list.")
    }
    .task {
      await store.loadSources()
      await store.loadRunners()
      if let detail = await store.loadDetail(id: automationId) {
        draft = detail
        saved = detail
      }
      await store.loadMemories(automationId: automationId)
      // The More menu lists them to move this automation into.
      if !teammates.loaded { await teammates.refresh() }
    }
    .task(id: store.runs(for: automationId).count) {
      await store.loadCalibration(automationId: automationId)
    }
  }

  @ViewBuilder
  private func page(_ automation: RemoteAutomation) -> some View {
    Form {
      if let error = store.error {
        Section { Banner(text: error, tone: .danger) }
      }
      if let section {
        if saved != nil {
          AutomationSectionPage(
            automationId: automationId, section: section, draft: $draft,
            rotateWebhook: {
              // The secret flag isn't an edit: keep Save dark when only it changed.
              let made = await store.rotateWebhook(id: automationId)
              if let made {
                saved?.webhook?.hasSecret = true
                saved?.webhook?.url = made.url
              }
              return made
            },
            followsChanged: { fresh in
              // Following is saved already; only unsaved edits keep Save lit.
              draft = draft.withFollows(from: fresh, saved: saved)
              saved = fresh
            })
        } else {
          Section { ProgressView().frame(maxWidth: .infinity) }
        }
      } else {
        AutomationOverviewPage(automation: automation, draft: saved)
      }
    }
    .formStyle(.grouped)
    .toggleStyle(.argusSwitch)
  }

  @ToolbarContentBuilder
  private func toolbar(_ automation: RemoteAutomation) -> some ToolbarContent {
    ToolbarItemGroup {
      Toggle(
        automation.enabled ? "Enabled" : "Paused",
        isOn: Binding(
          get: { automation.enabled },
          set: { on in
            draft.enabled = on
            saved?.enabled = on
            Task { await store.setEnabled(id: automationId, enabled: on) }
          })
      )
      .toggleStyle(.argusSwitch)
      .help(automation.enabled ? "Pause it" : "Turn it on")
      AutomationRunButton(automationId: automationId)
      if automation.teammateId != nil { TeammateOwnershipButton(automation: automation) }
      Menu {
        Button("Duplicate") { duplicate() }
          .disabled(duplicating)
        if automation.teammateId == nil { TeammateOwnershipMenu(automation: automation) }
        Divider()
        Button("Delete", role: .destructive) { confirmingDelete = true }
      } label: {
        Label("More", systemImage: "ellipsis.circle")
      }
      .clickable()
      .help("Duplicate, move to a teammate or delete")
      Button(saving ? "Saving" : saved == draft ? "Saved" : "Save Changes") { save() }
        .keyboardShortcut("s", modifiers: .command)
        .disabled(saving || saved == nil || saved == draft || !canSave)
        .help("Save every page's changes (⌘S)")
    }
  }

  private var canSave: Bool {
    !draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && !draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && draft.hasValidTrigger
  }

  private func save() {
    saving = true
    Task {
      if await store.save(id: automationId, input: RemoteAutomationInput(draft)) != nil,
        let detail = store.detailById[automationId]
      {
        draft = detail
        saved = detail
      }
      saving = false
    }
  }

  private func duplicate() {
    duplicating = true
    Task {
      await AutomationActions.duplicate(model, id: automationId)
      duplicating = false
    }
  }

  private func delete() {
    Task {
      guard await store.delete(id: automationId) else { return }
      model.navigate(.automations)
    }
  }
}
