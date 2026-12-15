package dev.houwert.argus.ui.automations

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationAccountPin
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.autonomyRung
import dev.houwert.argus.core.automations.withAutonomy
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationDetail
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationTriggerKind
import dev.houwert.argus.kit.util.Labels
import dev.houwert.argus.ui.components.BodyText
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.MenuChip
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.ScopeListGroup
import dev.houwert.argus.ui.components.SettingsChoiceRow
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.components.ToggleOption
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/** The glyph each settings row and page leads with. */
fun automationSectionIcon(section: AutomationSection): ImageVector = when (section) {
  AutomationSection.Instructions -> Icon.playbook
  AutomationSection.Schedule -> Icon.clock
  AutomationSection.Scope -> Icon.folder
  AutomationSection.Behaviour -> Icon.autonomy
  AutomationSection.Memory -> Icon.model
}

/**
 * One settings page of an automation, editing just its part of [draft]; the screen around it
 * saves. Each page stacks the old pages it holds, each under its own title. Memory is a list of
 * its own, not a draft, so it renders nothing here.
 */
@Composable
fun AutomationSectionContent(
  section: AutomationSection,
  draft: RemoteAutomationDetail,
  onChange: (RemoteAutomationDetail) -> Unit,
  context: AutomationFieldsContext,
  reviseError: String? = null,
  revise: (suspend (instruction: String) -> String?)? = null,
) {
  when (section) {
    AutomationSection.Instructions -> {
      PageGroupTitle("General")
      GeneralPage(draft, onChange)
      PageGroupTitle("Playbook")
      PlaybookPage(draft, onChange, context.hasControl, reviseError, revise)
    }
    AutomationSection.Schedule -> {
      PageGroupTitle("Trigger")
      TriggerPage(draft, onChange, context)
      if (AutomationSections.showsBeforeEachRun(draft)) {
        PageGroupTitle("Before Each Run")
        StartPage(draft, onChange)
      }
    }
    AutomationSection.Scope -> {
      ScopeListGroup(
        "Projects", AutomationFieldsText.projectOptions(context.projects, draft.repoRoots), draft.repoRoots,
        { onChange(draft.copy(repoRoots = it)) }, addLabel = "Add Projects",
        emptyTitle = "No projects", emptyBody = "Add the repos its runs may read and work in.",
        footer = "Runs may read and work in these repos.", editable = context.hasControl,
      )
      ScopeListGroup(
        "Signal sources",
        context.sources.map { ToggleOption(it.id, it.label, hint = if (it.available) null else "not configured", icon = Icon.signals) } +
          draft.sourceIds.filter { id -> context.sources.none { it.id == id } }.map { ToggleOption(it, it, hint = "not on this computer", icon = Icon.signals) },
        draft.sourceIds, { onChange(draft.copy(sourceIds = it)) }, addLabel = "Add Sources",
        emptyTitle = "No sources", emptyBody = "Sources feed its runs work: pull requests, issues, alerts.",
        editable = context.hasControl,
      )
    }
    AutomationSection.Behaviour -> {
      PageGroupTitle("Autonomy")
      AutonomyChoices(
        draft.autonomyRung, { onChange(draft.withAutonomy(it)) },
        footer = "A ceiling: the computer takes the lowest of this, its own default and the project's cap.",
        enabled = context.hasControl,
      )
      SettingsGroup(title = "Guardrails") { SettingsItem { GuardrailFields(draft.guardrails) { onChange(draft.copy(guardrails = it)) } } }
      PageGroupTitle("Runner and Model")
      ModelPage(draft, onChange, context)
      if (AutomationSections.showsReporting(draft)) {
        PageGroupTitle("Reporting")
        SettingsGroup(footer = "Each run's report is posted there too. Change it in Argus on the computer.") {
          SettingsValueRow("Slack channel", icon = Icon.slack, value = draft.reportSlackChannel?.let { Labels.slackChannel(it.name) } ?: "None")
        }
      }
    }
    AutomationSection.Memory -> Unit
  }
}

/** The title over one of the old pages a page now stacks. */
@Composable
private fun PageGroupTitle(title: String) {
  Text(title, Modifier.padding(top = 4.dp).semantics { heading() }, color = ArgusTheme.colors.text, style = ArgusTheme.typography.headline)
}

@Composable
private fun GeneralPage(draft: RemoteAutomationDetail, onChange: (RemoteAutomationDetail) -> Unit) {
  SettingsGroup(title = "Name") {
    SettingsItem { ThemedTextField(draft.name, { onChange(draft.copy(name = it)) }, "Name", input = TextInput.Name) }
  }
  SettingsGroup(title = "Description", footer = "What it does, for whoever reads the list.") {
    SettingsItem { ThemedTextField(draft.description, { onChange(draft.copy(description = it)) }, "What it does", multiline = true) }
  }
}

/** The kinds the phone can set; a Slack trigger is set on the computer. */
private data class TriggerChoice(val kind: RemoteAutomationTriggerKind, val title: String, val caption: String, val icon: ImageVector)

private val triggerChoices = listOf(
  TriggerChoice(RemoteAutomationTriggerKind.schedule, "Schedule", "On a repeating schedule, like weekday mornings.", Icon.history),
  TriggerChoice(RemoteAutomationTriggerKind.once, "Once", "At one time, then it pauses itself.", Icon.clock),
  TriggerChoice(RemoteAutomationTriggerKind.signal, "Signal", "When a pull request, CI run or issue changes.", Icon.signals),
  TriggerChoice(RemoteAutomationTriggerKind.webhook, "Webhook", "When another service calls its URL.", Icon.link),
  TriggerChoice(RemoteAutomationTriggerKind.manual, "Manual", "Only when someone presses Run now.", Icon.play),
)

@Composable
private fun TriggerPage(draft: RemoteAutomationDetail, onChange: (RemoteAutomationDetail) -> Unit, context: AutomationFieldsContext) {
  if (draft.triggerKind == RemoteAutomationTriggerKind.slack) {
    SettingsGroup(title = "Slack", footer = AutomationFieldsText.triggerCaption(draft.triggerKind)) {
      SettingsItem { BodyText(Labels.slackTriggerLabel(draft.slackChannel, draft.slackMatch, draft.slackText)) }
    }
    return
  }
  SettingsGroup(title = "Runs") {
    for (choice in triggerChoices) {
      SettingsChoiceRow(choice.title, draft.triggerKind == choice.kind, description = choice.caption, icon = choice.icon, enabled = context.hasControl) {
        onChange(AutomationFieldsText.withTriggerKind(draft, choice.kind))
      }
    }
  }
  if (draft.triggerKind != RemoteAutomationTriggerKind.manual) {
    val title = triggerChoices.firstOrNull { it.kind == draft.triggerKind }?.title
    SettingsGroup(title = title, footer = AutomationFieldsText.triggerCaption(draft.triggerKind)) {
      SettingsItem { TriggerKindFields(draft, onChange, context) }
    }
  }
  context.followingFor(draft)?.let { FollowingSection(draft.follows.orEmpty(), it) }
}

@Composable
private fun PlaybookPage(
  draft: RemoteAutomationDetail,
  onChange: (RemoteAutomationDetail) -> Unit,
  hasControl: Boolean,
  reviseError: String?,
  revise: (suspend (String) -> String?)?,
) {
  var revising by rememberSaveable { mutableStateOf(false) }
  SettingsGroup(title = "Playbook", footer = "Markdown instructions handed to the run's agent.") {
    SettingsItem {
      ThemedTextField(draft.playbook, { onChange(draft.copy(playbook = it)) }, "What should this run do?", multiline = true, lines = 8..30, mono = true)
    }
    if (hasControl && revise != null) {
      SettingsItem {
        Btn("Rewrite with Claude", tone = ButtonTone.Secondary, small = true, hugs = true, icon = Icon.draft, enabled = draft.playbook.isNotBlank()) {
          revising = true
        }
      }
    }
  }
  SettingsGroup(title = "Extra instructions", footer = "Added after the playbook on every run; they win where the two disagree.") {
    SettingsItem {
      ThemedTextField(
        draft.extraInstructions, { onChange(draft.copy(extraInstructions = it)) }, "Skip anything labelled needs-design.",
        multiline = true, lines = 3..12, mono = true,
      )
    }
  }
  if (revising && revise != null) {
    ReviseTextSheet(ReviseTextCopy.playbook, reviseError, revise, onApply = { onChange(draft.copy(playbook = it)) }, onDismiss = { revising = false })
  }
}

@Composable
private fun ModelPage(draft: RemoteAutomationDetail, onChange: (RemoteAutomationDetail) -> Unit, context: AutomationFieldsContext) {
  val runner = draft.runner?.let { id -> context.runners.firstOrNull { it.id == id } }
  val declaredModels = runner?.models.orEmpty()
  val teammatePin = draft.teammateDefaults?.claudeAccountId
  val offersAccount = AutomationAccountPin.appliesToRunner(draft.runner ?: draft.teammateDefaults?.runner) &&
    AutomationAccountPin.offered(context.accounts, draft.claudeAccountId, teammatePin)
  val footer = listOfNotNull(
    AutomationAccountPin.PINNED_CAPTION.takeIf { offersAccount && (draft.claudeAccountId ?: teammatePin) != null },
    AutomationAccountPin.TEAMMATE_CAPTION.takeIf { draft.teammateDefaults != null },
  ).joinToString(" ").ifEmpty { null }
  SettingsGroup(footer = footer) {
    if (context.runners.isNotEmpty()) {
      SettingsRow("Runner", description = "The agent its runs start.") {
        MenuChip("Runner", draft.runner ?: "", AutomationFieldsText.runnerOptions(context.runners), { onChange(AutomationFieldsText.withRunner(draft, it)) }, icon = Icon.terminal)
      }
    }
    if (offersAccount) {
      SettingsRow("Account") {
        MenuChip(
          "Account", draft.claudeAccountId ?: "",
          AutomationAccountPin.options(context.accounts, context.activeAccountId, draft.claudeAccountId, teammatePin).map {
            PickerOption(it.value, it.name, it.hint)
          },
          { onChange(draft.copy(claudeAccountId = it.ifEmpty { null })) }, icon = Icon.person,
        )
      }
    }
    // A runner that declares its models gets a menu; Claude Code only learns its list from a live handshake.
    if (declaredModels.isNotEmpty()) {
      SettingsRow("Model") {
        MenuChip("Model", draft.model ?: "", AutomationFieldsText.modelOptions(runner), { onChange(draft.copy(model = it.ifEmpty { null })) })
      }
    } else {
      SettingsRow("Model", description = "Blank uses the runner's default.", stacked = true) {
        ThemedTextField(draft.model ?: "", { onChange(draft.copy(model = it.ifEmpty { null })) }, "Default", mono = true, input = TextInput.Code)
      }
    }
  }
}

@Composable
private fun StartPage(draft: RemoteAutomationDetail, onChange: (RemoteAutomationDetail) -> Unit) {
  if (draft.precheckCommand != null) {
    SettingsGroup(title = "Precheck", footer = RunStartText.PRECHECK_CAPTION) { SettingsItem {
      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { PrecheckContent(draft, onChange) }
    } }
  }
  draft.continueConversation?.let { continues ->
    SettingsGroup(footer = RunStartText.CONTINUE_CAPTION) {
      SettingsToggleRow("Continue the previous run's conversation", continues, { onChange(draft.copy(continueConversation = it)) })
    }
  }
}
