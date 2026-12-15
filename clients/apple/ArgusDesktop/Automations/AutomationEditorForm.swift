import ArgusCore
import ArgusUI
import SwiftUI

/// One settings page of an automation: the old pages it holds, each a titled section. The screen
/// holds the draft every page edits, and saves it.
struct AutomationSectionPage: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  let automationId: String
  let section: AutomationSection
  @Binding var draft: RemoteAutomationDetail
  /// Makes a new webhook secret for the saved automation.
  var rotateWebhook: () async -> RemoteWebhookSecret? = { nil }
  /// The automation as the host holds it after a follow change.
  var followsChanged: (RemoteAutomationDetail) -> Void = { _ in }
  @State private var revising = false

  var body: some View {
    switch section {
    case .instructions:
      general
      playbook
    case .schedule:
      AutomationTriggerPage(draft: $draft, rotateWebhook: rotateWebhook, followsChanged: followsChanged)
      if draft.precheckCommand != nil || draft.continueConversation != nil { RunStartSection(draft: $draft) }
    case .scope:
      ProjectScopeSection(
        selection: $draft.repoRoots,
        footer: "Repos the run may read. A run that changes code works in a worktree of one of these.")
      SourceScopeSection(selection: $draft.sourceIds)
    case .behaviour:
      AutonomyRungsSection(autonomy: $draft.autonomy)
      GuardrailsSection(guardrails: $draft.guardrails)
      model
      if host.slackConfigured || draft.reportSlackChannel != nil {
        SlackReportSection(channel: $draft.reportSlackChannel)
      }
    case .memory: MemoriesSection(automationId: automationId)
    }
  }

  private var general: some View {
    Section {
      LabeledField("Name") { TextField("Name", text: $draft.name) }
      LabeledField("Description") {
        TextField("Description", text: $draft.description, prompt: Text("Shown in the automations list."), axis: .vertical)
          .lineLimit(2...5)
      }
    } header: {
      Text("General")
    } footer: {
      if draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        Text("It needs a name to save.").foregroundStyle(.red)
      }
    }
  }

  private var model: some View {
    Section {
      RunnerModelRows(runner: $draft.runner, model: $draft.model, runners: store.runners) {
        // A custom runner's own credentials drop the account.
        if !AutomationAccountPin.applies(toRunner: draft.runner) { draft.claudeAccountId = nil }
      }
      if offersAccount {
        Picker("Claude account", selection: accountBinding) {
          ForEach(
            AutomationAccountPin.options(
              accounts: host.claudeAccounts ?? [], activeId: host.activeClaudeAccountId,
              pinned: draft.claudeAccountId, teammatePin: teammatePin),
            id: \.value
          ) { Text($0.name).tag($0.value) }
        }
      }
    } header: {
      Text("Runner and model")
    } footer: {
      if offersAccount, (draft.claudeAccountId ?? teammatePin) != nil { Text(AutomationAccountPin.pinnedCaption) }
      if draft.teammateDefaults != nil { Text(AutomationAccountPin.teammateCaption) }
    }
    .task { if host.claudeAccounts == nil { await host.refreshClaudeAccounts() } }
  }

  private var offersAccount: Bool {
    AutomationAccountPin.applies(toRunner: draft.runner ?? draft.teammateDefaults?.runner)
      && AutomationAccountPin.offered(
        accounts: host.claudeAccounts ?? [], pinned: draft.claudeAccountId, teammatePin: teammatePin)
  }

  private var teammatePin: String? { draft.teammateDefaults?.claudeAccountId }

  private var accountBinding: Binding<String> {
    Binding(
      get: { draft.claudeAccountId ?? "" },
      set: { draft.claudeAccountId = $0.isEmpty ? nil : $0 })
  }

  @ViewBuilder private var playbook: some View {
    Section {
      PlaybookEditor(text: $draft.playbook, minHeight: 320).canvasFieldBox()
    } header: {
      HStack {
        Text("Playbook")
        Spacer()
        Button("Rewrite with Claude", systemImage: "sparkles") { revising = true }
          .controlSize(.small)
          .disabled(draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      }
    } footer: {
      Text("Markdown instructions handed to the run's agent.")
    }
    .argusSheet(isPresented: $revising) {
      RevisePlaybookSheet(playbook: draft.playbook, name: draft.name) { draft.playbook = $0 }
    }
    if draft.extraInstructions != nil {
      Section {
        TextEditor(text: Binding(get: { draft.extraInstructions ?? "" }, set: { draft.extraInstructions = $0 }))
          .font(.system(.body, design: .monospaced))
          .scrollContentBackground(.hidden)
          .frame(minHeight: 80)
          .canvasFieldBox()
      } header: {
        Text("Extra instructions")
      } footer: {
        Text("Added after the playbook on every run; they win where the two disagree.")
      }
    }
  }
}

/// What happens before a run's agent starts: the precheck that must exit 0,
/// and whether it picks up the previous run's conversation.
struct RunStartSection: View {
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    Section {
      if draft.precheckCommand != nil {
        // A command outgrows a label-and-value row, so it gets the full width.
        TextField(
          "Precheck command",
          text: Binding(get: { draft.precheckCommand ?? "" }, set: { draft.precheckCommand = $0 }),
          prompt: Text("Precheck command, e.g. ./scripts/has-new-work.sh"), axis: .vertical
        )
        .labelsHidden()
        .font(.system(.body, design: .monospaced))
        LabeledField("Timeout (seconds)") {
          TextField(
            "Timeout (seconds)",
            value: Binding(
              get: { draft.precheckTimeoutSeconds ?? AutomationText.defaultPrecheckTimeout },
              set: { draft.precheckTimeoutSeconds = max(1, $0.rounded()) }),
            format: .number
          )
          .monospacedDigit()
        }
      }
      if draft.continueConversation != nil {
        Toggle(
          "Continue the previous run's conversation",
          isOn: Binding(get: { draft.continueConversation ?? false }, set: { draft.continueConversation = $0 }))
      }
    } header: {
      Text("Before each run")
    } footer: {
      Text(
        [
          draft.precheckCommand != nil ? AutomationText.precheckCaption : nil,
          draft.continueConversation == true ? AutomationText.continueCaption : nil,
        ].compactMap(\.self).joined(separator: " "))
    }
  }
}
