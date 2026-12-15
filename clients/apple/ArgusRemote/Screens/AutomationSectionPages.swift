import ArgusUI
import SwiftUI

/// Name and description.
struct AutomationGeneralPage: View {
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      SettingsGroup("General", footer: "The name shows in the inbox, in notifications and on every run.") {
        SettingsRow("Name", stacked: true) {
          ThemedTextField(placeholder: "Name", text: $draft.name, input: .name)
        }
        SettingsRow("Description", stacked: true) {
          ThemedTextField(placeholder: "What it does", text: $draft.description, multiline: true, lines: 2...6)
        }
      }
    }
  }
}

/// The playbook and the extra instructions appended after it.
struct AutomationPlaybookPage: View {
  @Environment(HostStore.self) private var host
  @Binding var draft: RemoteAutomationDetail
  @State private var revising = false

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      SettingsGroup("Playbook", footer: "Markdown instructions handed to the run's agent.") {
        ThemedTextField(
          placeholder: "What should this run do?", text: $draft.playbook,
          multiline: true, lines: 10...40, mono: true)
        if host.hasControl {
          PhoneActionRow("Rewrite with Claude", systemImage: Icon.draft) { revising = true }
            .disabled(draft.playbook.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
      }
      // Nil means the computer is too old to keep them.
      if draft.extraInstructions != nil {
        SettingsGroup(
          "Extra instructions", footer: "Added after the playbook on every run; they win where the two disagree."
        ) {
          ThemedTextField(
            placeholder: "Skip anything labelled needs-design.",
            text: Binding(get: { draft.extraInstructions ?? "" }, set: { draft.extraInstructions = $0 }),
            multiline: true, lines: 3...12, mono: true)
        }
      }
    }
    .sheet(isPresented: $revising) {
      RevisePlaybookSheet(playbook: draft.playbook, name: draft.name) { draft.playbook = $0 }
    }
  }
}

/// Which runner, model and Claude account a run uses.
struct AutomationModelPage: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Binding var draft: RemoteAutomationDetail

  private var declaredModels: [RemoteRunner.Model] {
    draft.runner.flatMap { id in store.runners.first { $0.id == id } }?.models ?? []
  }

  private var offersAccount: Bool {
    AutomationAccountPin.applies(toRunner: draft.runner ?? draft.teammateDefaults?.runner)
      && AutomationAccountPin.offered(
        accounts: host.claudeAccounts ?? [], pinned: draft.claudeAccountId, teammatePin: teammatePin)
  }

  private var teammatePin: String? { draft.teammateDefaults?.claudeAccountId }

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      if !store.runners.isEmpty {
        SettingsGroup("Runner") {
          PhoneChoiceRow(
            "Default", caption: "Use the computer's default", image: RunnerIcon.image(RunnerMark?.none), selected: draft.runner == nil
          ) {
            pickRunner(nil)
          }
          ForEach(store.runners, id: \.id) { runner in
            PhoneChoiceRow(
              runner.displayName, caption: runner.pickerHint, image: RunnerIcon.image(runner.icon),
              selected: draft.runner == runner.id
            ) {
              pickRunner(runner.id)
            }
            .disabled(!runner.isAvailable)
          }
        }
      }
      // Claude Code only learns its models from a live handshake, so there it stays free text.
      if declaredModels.isEmpty {
        SettingsGroup("Model", footer: "Blank uses the runner's default.") {
          ThemedTextField(
            placeholder: "Default",
            text: Binding(get: { draft.model ?? "" }, set: { draft.model = $0.isEmpty ? nil : $0 }),
            mono: true, input: .code)
        }
      } else {
        SettingsGroup("Model") {
          PhoneChoiceRow("Default", caption: "Use the runner's default", selected: draft.model == nil) {
            draft.model = nil
          }
          ForEach(declaredModels, id: \.value) { model in
            PhoneChoiceRow(model.displayName, caption: model.description, selected: draft.model == model.value) {
              draft.model = model.value
            }
          }
        }
      }
      if offersAccount {
        SettingsGroup(
          "Claude account",
          footer: (draft.claudeAccountId ?? teammatePin) == nil ? nil : AutomationAccountPin.pinnedCaption
        ) {
          ForEach(accountOptions, id: \.value) { option in
            PhoneChoiceRow(option.name, caption: option.hint, selected: (draft.claudeAccountId ?? "") == option.value) {
              draft.claudeAccountId = option.value.isEmpty ? nil : option.value
            }
          }
        }
      }
    }
    .task { if host.claudeAccounts == nil { await host.refreshClaudeAccounts() } }
  }

  private var accountOptions: [AutomationAccountPin.Option] {
    AutomationAccountPin.options(
      accounts: host.claudeAccounts ?? [], activeId: host.activeClaudeAccountId, pinned: draft.claudeAccountId,
      teammatePin: teammatePin)
  }

  /// Model ids don't carry across runners, and a custom runner brings its own credentials.
  private func pickRunner(_ id: String?) {
    guard id != draft.runner else { return }
    draft.runner = id
    draft.model = nil
    if !AutomationAccountPin.applies(toRunner: id) { draft.claudeAccountId = nil }
  }
}

/// Where reports go. The phone can't pick a Slack channel, so this only says.
struct AutomationReportingPage: View {
  let draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      SettingsGroup("Reporting", footer: "Change where reports go in Argus on the Mac.") {
        SettingsRow("Inbox", description: "Every run's report lands in the inbox.")
        if let channel = draft.reportSlackChannel {
          SettingsRow("Slack", description: "Each finished run's report is also posted here.") {
            Text("#\(channel.name)").font(.scaled(size: 15))
          }
        }
      }
    }
  }
}

/// The precheck command and whether a run picks up the previous conversation.
struct AutomationStartPage: View {
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      if draft.precheckCommand != nil {
        SettingsGroup("Before Each Run", footer: AutomationText.precheckCaption) {
          SettingsRow("Command", description: "Blank runs every time.", stacked: true) {
            ThemedTextField(
              placeholder: "./scripts/has-new-work.sh",
              text: Binding(get: { draft.precheckCommand ?? "" }, set: { draft.precheckCommand = $0 }),
              multiline: true, lines: 1...4, mono: true, input: .code)
          }
          SettingsRow("Timeout", description: "Seconds before the precheck counts as failed.") {
            ThemedTextField(
              placeholder: "60",
              text: Binding(
                get: { String(Int(draft.precheckTimeoutSeconds ?? AutomationText.defaultPrecheckTimeout)) },
                set: { draft.precheckTimeoutSeconds = AutomationText.precheckTimeout(parsing: $0) }),
              keyboard: .decimalPad, mono: true, input: .code)
              .frame(width: 80)
          }
        }
      }
      if draft.continueConversation != nil {
        SettingsGroup(draft.precheckCommand == nil ? "Before Each Run" : nil, footer: AutomationText.continueCaption) {
          SettingsToggleRow(
            "Continue the previous run",
            isOn: Binding(get: { draft.continueConversation ?? false }, set: { draft.continueConversation = $0 }))
        }
      }
    }
  }
}

/// What its runs have learned. Each memory saves on its own from its sheet.
struct AutomationMemoryPage: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  let automationId: String

  /// `.some(nil)` adds one, `nil` is closed.
  @State private var openMemory: MemorySelection?

  private struct MemorySelection: Identifiable {
    let memory: RemoteAutomationMemory?
    var id: String { memory?.name ?? "+new" }
  }

  var body: some View {
    let items = store.memoriesById[automationId] ?? []
    SettingsPage {
      SettingsGroup(footer: "Runs save what they learn here so the next one doesn't start from scratch.") {
        if items.isEmpty {
          PhoneEmptyRow("Nothing yet", message: "No run has saved a memory.")
        }
        ForEach(items) { memory in
          Button { openMemory = MemorySelection(memory: memory) } label: { row(memory) }
            .buttonStyle(.settingsRow)
            .settingsRowFlush()
        }
        if host.hasControl {
          PhoneAddRow("Add Memory") { openMemory = MemorySelection(memory: nil) }
            .disabled(host.connection != .ready)
        }
      }
    }
    .liveRefresh(enabled: host.connection == .ready) { await store.loadMemories(automationId: automationId) }
    .sheet(item: $openMemory) { MemoryEditorSheet(automationId: automationId, memory: $0.memory) }
  }

  private func row(_ memory: RemoteAutomationMemory) -> some View {
    HStack(alignment: .top, spacing: 10) {
      VStack(alignment: .leading, spacing: 3) {
        Text(memory.name)
          .font(.scaled(size: 14, weight: .semibold, design: .monospaced))
          .foregroundStyle(theme.text)
          .lineLimit(1)
        Text(memory.description)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(2)
      }
      Spacer(minLength: 6)
      Badge(label: memory.type.rawValue)
      Image(systemName: "chevron.right")
        .font(.scaled(size: 12, weight: .semibold))
        .foregroundStyle(theme.textMuted)
        .padding(.top, 3)
    }
    .padding(SettingsLayout.rowPadding)
    .contentShape(.rect)
  }
}
