package dev.houwert.argus.desktop.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import androidx.savedstate.read
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.navigation.Router
import dev.houwert.argus.app.navigation.uriEncode
import dev.houwert.argus.app.screens.MoreScreen
import dev.houwert.argus.app.screens.account.AccountScreen
import dev.houwert.argus.app.screens.account.AddComputerScreen
import dev.houwert.argus.app.screens.accounts.ClaudeAccountsScreen
import dev.houwert.argus.app.screens.accounts.RunnerRegistryScreen
import dev.houwert.argus.app.screens.agent.McpServersScreen
import dev.houwert.argus.app.screens.automations.AutomationEditorScreen
import dev.houwert.argus.app.screens.automations.AutomationScreen
import dev.houwert.argus.app.screens.automations.AutomationSectionScreen
import dev.houwert.argus.app.screens.automations.AutomationsScreen
import dev.houwert.argus.app.screens.automations.DescribeAutomationScreen
import dev.houwert.argus.app.screens.automations.RunScreen
import dev.houwert.argus.app.screens.automations.UpcomingScreen
import dev.houwert.argus.app.screens.blueprints.BlueprintEditorScreen
import dev.houwert.argus.app.screens.blueprints.BlueprintsScreen
import dev.houwert.argus.app.screens.blueprints.GenerateBlueprintScreen
import dev.houwert.argus.app.screens.computers.ComputerScreen
import dev.houwert.argus.app.screens.computers.IntegrationScreen
import dev.houwert.argus.app.screens.design.DesignScreen
import dev.houwert.argus.app.screens.files.FileSearchScreen
import dev.houwert.argus.app.screens.files.QuickOpenScreen
import dev.houwert.argus.app.screens.git.CommitScreen
import dev.houwert.argus.app.screens.git.FileDiffScreen
import dev.houwert.argus.app.screens.git.PullRequestScreen
import dev.houwert.argus.app.screens.git.PullRequestsScreen
import dev.houwert.argus.app.screens.git.ReviewGuideScreen
import dev.houwert.argus.app.screens.git.WarningsScreen
import dev.houwert.argus.app.screens.home.AgentsScreen
import dev.houwert.argus.app.screens.home.ArchivedSessionsScreen
import dev.houwert.argus.app.screens.home.ComputersScreen
import dev.houwert.argus.app.screens.home.SearchScreen
import dev.houwert.argus.app.screens.inbox.InboxScreen
import dev.houwert.argus.app.screens.inbox.ProposalScreen
import dev.houwert.argus.app.screens.issues.IssueScreen
import dev.houwert.argus.app.screens.issues.IssuesScreen
import dev.houwert.argus.app.screens.newproject.CloneRepositoryScreen
import dev.houwert.argus.app.screens.newproject.NewProjectScreen
import dev.houwert.argus.app.screens.project.ProjectScreen
import dev.houwert.argus.app.screens.quickrun.QuickRunScreen
import dev.houwert.argus.app.screens.session.SessionTimelineScreen
import dev.houwert.argus.app.screens.session.StoppedAgentScreen
import dev.houwert.argus.app.screens.skills.SkillInstallScreen
import dev.houwert.argus.app.screens.skills.SkillsScreen
import dev.houwert.argus.app.screens.teammates.TeammateDutiesScreen
import dev.houwert.argus.app.screens.teammates.TeammateGalleryScreen
import dev.houwert.argus.app.screens.teammates.TeammateMemoryScreen
import dev.houwert.argus.app.screens.teammates.TeammateScreen
import dev.houwert.argus.app.screens.teammates.TeammateSectionScreen
import dev.houwert.argus.app.screens.teammates.TeammateSettingsScreen
import dev.houwert.argus.app.screens.teammates.TeammatesScreen
import dev.houwert.argus.app.screens.usage.UsageModelScreen
import dev.houwert.argus.app.screens.usage.UsageModelsScreen
import dev.houwert.argus.app.screens.usage.UsagePricesScreen
import dev.houwert.argus.app.screens.usage.UsageScreen
import dev.houwert.argus.ui.icons.Icon

/**
 * A shared screen in the center, rooted at [root], with the screens it pushes that have no window
 * route of their own stacked over it (an editor, a run). Back pops them, then the window's history.
 */
@Composable
fun ScreenStack(root: Route, router: DesktopRouter, modifier: Modifier = Modifier) =
  ScreenStack(router, modifier) { SharedScreen(root) }

/** A stack over a screen of the desktop's own, such as `/assistant`, so what it opens stacks over it. */
@Composable
fun ScreenStack(router: DesktopRouter, modifier: Modifier = Modifier, root: @Composable () -> Unit) {
  val controller = rememberNavController()
  DisposableEffect(controller) {
    router.attach(controller)
    onDispose { router.detach(controller) }
  }
  NavHost(controller, startDestination = Router.ROOT, modifier = modifier) {
    composable(Router.ROOT) { root() }
    composable("${Router.PUSHED}/{${Router.ARG}}", arguments = listOf(navArgument(Router.ARG) { type = NavType.StringType })) { entry ->
      entry.arguments?.read { getStringOrNull(Router.ARG) }?.let(Route::decode)?.let { SharedScreen(it) }
    }
  }
}

/** Route to shared screen; the phone's own (pairing, its session and file screens) have desktop counterparts. */
@Composable
fun SharedScreen(route: Route) {
  when (route) {
    Route.Agents -> AgentsScreen()
    Route.ArchivedSessions -> ArchivedSessionsScreen()
    is Route.StoppedAgent -> StoppedAgentScreen(route)
    is Route.Timeline -> SessionTimelineScreen(route)
    is Route.McpServers -> McpServersScreen(route)
    is Route.FileDiff -> FileDiffScreen(route.sessionId, route.path, route.mode)
    is Route.Commit -> CommitScreen(route.sessionId, route.hash, route.subject)
    Route.PullRequests -> PullRequestsScreen()
    is Route.PullRequest -> PullRequestScreen(route.repo, route.number, route.label, route.guide, route.tab, route.run, route.job)
    is Route.ReviewGuide -> ReviewGuideScreen(route.target, route.label)
    Route.Notifications -> WarningsScreen()
    Route.Computers -> ComputersScreen()
    is Route.Project -> ProjectScreen(route.repoRoot, route.name)
    is Route.QuickOpen -> QuickOpenScreen(route.sessionId, route.label)
    is Route.FileSearch -> FileSearchScreen(route.sessionId, route.label)
    Route.QuickRun -> QuickRunScreen()
    is Route.NewProject -> NewProjectScreen(route.blueprintId)
    Route.CloneRepository -> CloneRepositoryScreen()
    Route.Skills -> SkillsScreen()
    is Route.InstallSkill -> SkillInstallScreen(route.url)
    is Route.Search -> SearchScreen(route.query)
    Route.Automations -> AutomationsScreen()
    is Route.Automation -> AutomationScreen(route.id, route.label)
    is Route.AutomationSection -> AutomationSectionScreen(route.id, route.label, route.section)
    is Route.AutomationEditor -> AutomationEditorScreen(route.id, route.label)
    Route.DescribeAutomation -> DescribeAutomationScreen()
    Route.DescribeTeammate -> DescribeAutomationScreen(forTeammate = true)
    Route.UpcomingRuns -> UpcomingScreen()
    is Route.Run -> RunScreen(route.id, route.label)
    Route.Teammates -> TeammatesScreen()
    Route.TeammateGallery -> TeammateGalleryScreen()
    is Route.Teammate -> TeammateScreen(route.id, route.label, route.threadId, route.messageId)
    is Route.TeammateSettings -> TeammateSettingsScreen(route.id, route.label)
    is Route.TeammateSection -> TeammateSectionScreen(route.id, route.label, route.page)
    is Route.TeammateDuties -> TeammateDutiesScreen(route.id, route.label)
    is Route.TeammateMemory -> TeammateMemoryScreen(route.id, route.label)
    Route.Inbox -> InboxScreen()
    is Route.Proposal -> ProposalScreen(route.id)
    Route.Blueprints -> BlueprintsScreen()
    is Route.Blueprint -> BlueprintEditorScreen(route.id)
    Route.GenerateBlueprint -> GenerateBlueprintScreen()
    Route.Issues -> IssuesScreen()
    is Route.Issue -> IssueScreen(route.ref)
    is Route.Design -> DesignScreen(route.url, route.sessionId)
    Route.Account -> AccountScreen()
    Route.AddComputer -> AddComputerScreen()
    is Route.Computer -> ComputerScreen(route.deviceId)
    is Route.Integration -> IntegrationScreen(route.kind)
    Route.ClaudeAccounts -> ClaudeAccountsScreen()
    Route.RunnerRegistry -> RunnerRegistryScreen()
    Route.Usage -> UsageScreen()
    is Route.UsageModel -> UsageModelScreen(route)
    Route.UsagePrices -> UsagePricesScreen()
    Route.UsageModels -> UsageModelsScreen()
    Route.More -> MoreScreen()
    else -> SlotPlaceholder(Icon.desktop, "Not on this platform yet", "This screen hasn't come to Argus for Windows and Linux yet.")
  }
}
