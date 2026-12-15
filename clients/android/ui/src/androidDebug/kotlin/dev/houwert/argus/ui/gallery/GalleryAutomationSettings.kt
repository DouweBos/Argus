package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.core.automations.newAutomationDetail
import dev.houwert.argus.core.automations.withAutonomy
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.teammates.ProjectAutonomy
import dev.houwert.argus.core.teammates.TeammateSettings
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.AutonomyLevel
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.protocol.generated.RemoteSignalSource
import dev.houwert.argus.kit.protocol.generated.RemoteSignalSourceMode
import dev.houwert.argus.kit.protocol.generated.SlackChannelRef
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateProjectAutonomy
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.ui.automations.AutomationFieldsContext
import dev.houwert.argus.ui.automations.AutomationFieldsText
import dev.houwert.argus.ui.automations.AutomationSectionContent
import dev.houwert.argus.ui.components.ChecklistPicker
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SettingsChoiceRow
import dev.houwert.argus.ui.components.SettingsEmptyItem
import dev.houwert.argus.ui.components.SettingsItemRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateAutonomyContent
import dev.houwert.argus.ui.teammates.TeammateProjectsGroup
import dev.houwert.argus.ui.teammates.TeammateSettingsHeader
import dev.houwert.argus.ui.teammates.TeammateSettingsRows


/** A dozen projects, as a busy computer has. */
private val projects = galleryProjects.map { RemoteProject("/Users/me/Work/$it", it) }
private fun root(name: String) = "/Users/me/Work/$name"

private val sources = listOf(
  RemoteSignalSource("github", "GitHub pull requests", RemoteSignalSourceMode.native, true),
  RemoteSignalSource("linear", "Linear issues", RemoteSignalSourceMode.native, true),
  RemoteSignalSource("sentry", "Sentry alerts", RemoteSignalSourceMode.native, false),
)

private val context = AutomationFieldsContext(sources = sources, projects = projects, hasControl = true)

private val detail = newAutomationDetail(
  name = "Stale pull requests",
  playbook = "# Stale pull requests\n\nList open PRs with no review for 7 days.\nPing their authors in the report.",
  repoRoots = listOf(root("Argus"), root("website"), root("payments-api")),
  sourceIds = listOf("github"),
  precheckCommand = "./scripts/has-stale-prs.sh",
  continueConversation = true,
).copy(
  id = "a1", description = "Finds pull requests nobody has reviewed for a week and nudges their authors.",
  reportSlackChannel = SlackChannelRef("C1", "eng-reviews"),
).withAutonomy(Autonomy.Draft)

private val reviewer = MethodsTypes.TeammatesGetResult(
  Teammate(
    "review", "Reviewer", "reviewer", "Reads every pull request", TeammateColor.purple, teammateAvatar(TeammateSymbol.wrench),
    enabled = true, scope = TeammateScope(listOf(root("Argus"), root("website"), root("docs"))), sourceIds = emptyList(),
    autonomy = AutonomyLevel("propose"), projectAutonomy = listOf(TeammateProjectAutonomy(root("Argus"), AutonomyLevel("pr"))),
    guardrails = AutomationGuardrails(0.7, 1.0, 20.0, 5.0, 30.0, listOf("infra/**"), false, true, false), createdAt = 0.0, updatedAt = 0.0,
  ),
  soul = "You review pull requests carefully and kindly.", duties = emptyList(), memoryCount = 4.0,
)

/** The automation and teammate settings: overviews of rows, and the pages they open. */
@Composable
internal fun AutomationSettingsGalleryStories() {
  AutomationOverviewGalleryStories()
  for (section in listOf(AutomationSection.Instructions, AutomationSection.Schedule, AutomationSection.Scope, AutomationSection.Behaviour)) {
    Story("${AutomationSections.title(section)} page") {
      var draft by remember { mutableStateOf(detail) }
      Page { AutomationSectionContent(section, draft, { draft = it }, context, revise = { it }) }
    }
  }
  Story("Scope page, empty") {
    var draft by remember { mutableStateOf(detail.copy(repoRoots = emptyList(), sourceIds = emptyList())) }
    Page { AutomationSectionContent(AutomationSection.Scope, draft, { draft = it }, context) }
  }
  Story("Add Projects picker") {
    var picked by remember { mutableStateOf(listOf(root("docs"))) }
    val rest = AutomationFieldsText.projectOptions(projects, emptyList()).filter { it.id !in detail.repoRoots }
    ChecklistPicker(rest, picked, { picked = it })
  }
  Story("Teammate settings") {
    val t = reviewer.teammate
    Page {
      TeammateSettingsHeader(t.name, t.handle, t.tagline, t.color, TeammateSymbol.wrench, t.enabled, hasControl = true, onEnabledChange = {})
      TeammateSettingsRows(summary = { TeammateSettings.summary(it, reviewer, projects.associate { p -> p.repoRoot to p.name }) }, canOpen = { true }) {}
    }
  }
  Story("Teammate projects page") {
    var scope by remember { mutableStateOf(reviewer.teammate.scope.repoRoots + root("legacy")) }
    var overrides by remember { mutableStateOf(ProjectAutonomy.of(reviewer.teammate)) }
    Page {
      TeammateProjectsGroup(
        AutomationFieldsText.projectOptions(projects, scope), scope, { scope = it }, overrides, Autonomy.Propose, { overrides = it }, editable = true,
      )
    }
  }
  Story("Teammate autonomy page") {
    var autonomy by remember { mutableStateOf<Autonomy?>(Autonomy.Propose) }
    var guardrails by remember { mutableStateOf(TeammateSettings.editable(reviewer.teammate.guardrails)) }
    Page { TeammateAutonomyContent(autonomy, { autonomy = it }, guardrails, { guardrails = it }, editable = true) }
  }
  Story("Settings rows") {
    var pick by remember { mutableStateOf("b") }
    SettingsGroup(title = "Choice rows") {
      SettingsChoiceRow("Inherit", pick == "a", description = "Use the computer's default.") { pick = "a" }
      SettingsChoiceRow("Propose", pick == "b", description = Autonomy.Propose.caption, icon = Icon.autonomy) { pick = "b" }
    }
    SettingsGroup(title = "Item rows") {
      SettingsItemRow("Argus", icon = Icon.folder, onRemove = {})
      SettingsItemRow("legacy", icon = Icon.folder, hint = "not open on this computer", onRemove = {})
    }
    SettingsGroup { SettingsItem { MutedText("A value row and an empty item follow.") } }
    SettingsGroup {
      SettingsValueRow("Status", value = "Paused")
      SettingsEmptyItem("No projects", "Add the repos it looks after.")
    }
  }
}

/** A settings page's column, without its own scroll: the gallery already scrolls. */
@Composable
private fun Page(content: @Composable () -> Unit) {
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(26.dp)) { content() }
}
