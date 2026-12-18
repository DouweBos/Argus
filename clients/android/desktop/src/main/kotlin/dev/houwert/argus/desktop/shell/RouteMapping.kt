package dev.houwert.argus.desktop.shell

import dev.houwert.argus.core.routing.PullRequestRouteTab
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.core.routing.WidgetsFocus
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.core.usage.default
import dev.houwert.argus.kit.protocol.generated.UsageRange

/** Where a shared screen's push lands on the desktop. */
sealed interface DesktopDestination {
  /** A window route: the sidebar, history and deep links all see it. */
  data class Window(val route: ArgusRoute) : DesktopDestination
  /** A tab in the runtime panel of the session on screen. */
  data class RuntimeTab(val tab: String, val arg: String? = null) : DesktopDestination
  /** The new session dialog, on a project when one is given. */
  data class NewSession(val repoRoot: String?) : DesktopDestination
  /** No route of its own: pushed onto the center's stack, under the screen that opened it. */
  data object Stack : DesktopDestination
}

/** The two-way map between the phone's [Route]s, which the shared screens push, and the window's [ArgusRoute]s. */
object DesktopRoutes {
  /** [sessionOfAgent] finds an agent's session; an agent not yet known stays on the stack. */
  fun destination(route: Route, sessionOfAgent: (String) -> String?): DesktopDestination {
    fun window(to: ArgusRoute) = DesktopDestination.Window(to)
    return when (route) {
      Route.Projects -> window(ArgusRoute.Home)
      Route.Agents -> window(ArgusRoute.Agents)
      is Route.Session -> window(ArgusRoute.Session(route.id))
      is Route.Agent -> sessionOfAgent(route.id)?.let { window(ArgusRoute.Session(it, route.id)) } ?: DesktopDestination.Stack
      is Route.NewSession -> DesktopDestination.NewSession(route.repoRoot)
      is Route.CompareRun -> window(ArgusRoute.CompareRun(route.groupId))
      Route.ArchivedSessions -> window(ArgusRoute.ArchivedSessions)
      is Route.Changes -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Working))
      is Route.Timeline -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Timeline()))
      is Route.TurnChanges -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Timeline(route.checkpointId)))
      is Route.Stashes -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Stashes))
      is Route.Actions -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Actions()))
      is Route.ActionRun -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Actions(route.runId)))
      is Route.ActionWorkflowFile -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.ActionsWorkflowFile(route.path, route.ref)))
      is Route.ActionJob -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Actions(route.runId, route.jobId)))
      is Route.Branches -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Branches()))
      is Route.Branch -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Branches(route.branch.name)))
      is Route.BranchCompare -> window(ArgusRoute.SessionGit(route.sessionId, GitRoute.Compare(route.left, route.right)))
      is Route.File -> window(ArgusRoute.SessionCode(route.sessionId, route.path, route.line))
      is Route.Terminals -> DesktopDestination.RuntimeTab(RUNTIME_TERMINAL)
      is Route.Terminal -> DesktopDestination.RuntimeTab(RUNTIME_TERMINAL, route.id)
      Route.Devices -> window(ArgusRoute.Devices)
      is Route.Device -> window(ArgusRoute.Device(route.platform, route.id))
      Route.Inbox -> window(ArgusRoute.Inbox())
      is Route.Proposal -> window(ArgusRoute.Proposal(route.id))
      Route.PullRequests -> window(ArgusRoute.PullRequests)
      is Route.PullRequest -> window(if (route.guide) ArgusRoute.PullRequestGuide(route.repo, route.number) else ArgusRoute.PullRequest(route.repo, route.number, PullRequestRouteTab.fromRaw(route.tab), route.run, route.job))
      Route.Issues -> window(ArgusRoute.Issues())
      is Route.Issue -> window(ArgusRoute.Issues(issue = route.ref))
      is Route.Design -> window(ArgusRoute.Design(route.url, route.sessionId))
      Route.Automations -> window(ArgusRoute.Automations)
      is Route.Automation -> window(ArgusRoute.Automation(route.id))
      is Route.AutomationSection ->
        AutomationSection.fromSegment(route.section)?.let { window(ArgusRoute.AutomationSettings(route.id, it)) } ?: DesktopDestination.Stack
      Route.QuickRun -> window(ArgusRoute.QuickRun())
      Route.DescribeAutomation -> window(ArgusRoute.DescribeAutomation)
      Route.DescribeTeammate -> window(ArgusRoute.DescribeTeammate)
      Route.UpcomingRuns -> window(ArgusRoute.UpcomingRuns)
      Route.Teammates -> window(ArgusRoute.Teammates)
      Route.TeammateGallery -> window(ArgusRoute.TeammateGallery)
      is Route.Teammate -> window(ArgusRoute.Teammate(route.id, TeammatePage.Chat(route.threadId, route.messageId)))
      is Route.TeammateSettings -> window(ArgusRoute.Teammate(route.id, TeammatePage.Overview))
      is Route.TeammateSection ->
        listOf(TeammatePage.Profile, TeammatePage.Soul, TeammatePage.Projects, TeammatePage.Autonomy, TeammatePage.Duties, TeammatePage.Memory)
          .firstOrNull { it.segment == route.page }?.let { window(ArgusRoute.Teammate(route.id, it)) }
          ?: DesktopDestination.Stack
      is Route.TeammateDuties -> window(ArgusRoute.Teammate(route.id, TeammatePage.Duties))
      is Route.TeammateMemory -> window(ArgusRoute.Teammate(route.id, TeammatePage.Memory))
      Route.Blueprints -> window(ArgusRoute.Blueprints)
      is Route.Widgets -> window(ArgusRoute.Widgets(
        when {
          route.templates -> WidgetsFocus.Templates
          else -> route.widgetId?.let { WidgetsFocus.Widget(it) } ?: WidgetsFocus.None
        },
      ))
      is Route.Blueprint -> window(ArgusRoute.Blueprint(route.id))
      Route.GenerateBlueprint -> window(ArgusRoute.GenerateBlueprint)
      is Route.NewProject -> window(ArgusRoute.NewProject(route.blueprintId))
      Route.CloneRepository -> window(ArgusRoute.CloneRepository)
      Route.Skills -> window(ArgusRoute.Skills)
      is Route.InstallSkill -> window(ArgusRoute.InstallSkill(route.url))
      Route.Notifications -> window(ArgusRoute.Notifications)
      Route.Usage -> window(ArgusRoute.Usage(UsageTab.Limits))
      is Route.UsageModel -> window(ArgusRoute.UsageModel(route.tab, route.runner, route.model, route.range))
      Route.UsagePrices -> window(ArgusRoute.UsagePrices)
      Route.UsageModels -> window(ArgusRoute.UsageModels)
      Route.RunnerRegistry -> window(ArgusRoute.RunnerRegistry)
      Route.Settings -> window(ArgusRoute.Settings())
      is Route.SettingsPage -> window(ArgusRoute.Settings(route.pane))
      else -> DesktopDestination.Stack
    }
  }

  /** The shared screen the center shows for [route]; null for the shell's own views and the slots'. */
  fun screen(route: ArgusRoute): Route? = when (route) {
    ArgusRoute.Agents -> Route.Agents
    ArgusRoute.ArchivedSessions -> Route.ArchivedSessions
    is ArgusRoute.Inbox -> Route.Inbox
    is ArgusRoute.Proposal -> Route.Proposal(route.id)
    ArgusRoute.PullRequests -> Route.PullRequests
    is ArgusRoute.PullRequest -> Route.PullRequest(route.repo, route.number, "#${route.number}", tab = route.tab?.rawValue, run = route.run, job = route.job)
    is ArgusRoute.PullRequestGuide -> Route.PullRequest(route.repo, route.number, "#${route.number}", guide = true)
    is ArgusRoute.Issues -> route.issue?.let { Route.Issue(it) } ?: Route.Issues
    is ArgusRoute.Design -> Route.Design(route.url, route.session)
    ArgusRoute.Automations -> Route.Automations
    is ArgusRoute.Automation -> route.runId?.let { Route.Run(it, "Run") } ?: Route.Automation(route.id, "Automation")
    is ArgusRoute.AutomationSettings -> Route.AutomationSection(route.id, "Automation", route.section.rawValue)
    is ArgusRoute.QuickRun -> route.runId?.let { Route.Run(it, "Run") } ?: Route.QuickRun
    ArgusRoute.DescribeAutomation -> Route.DescribeAutomation
    ArgusRoute.UpcomingRuns -> Route.UpcomingRuns
    ArgusRoute.Teammates -> Route.Teammates
    ArgusRoute.TeammateGallery -> Route.TeammateGallery
    ArgusRoute.DescribeTeammate -> Route.DescribeTeammate
    is ArgusRoute.Teammate -> when (val page = route.page) {
      is TeammatePage.Chat -> Route.Teammate(route.id, "Teammate", page.threadId, page.messageId)
      TeammatePage.Overview -> Route.TeammateSettings(route.id, "Teammate")
      TeammatePage.Duties -> Route.TeammateDuties(route.id, "Teammate")
      TeammatePage.Memory -> Route.TeammateMemory(route.id, "Teammate")
      else -> Route.TeammateSection(route.id, "Teammate", page.segment.orEmpty())
    }
    ArgusRoute.Blueprints -> Route.Blueprints
    is ArgusRoute.Blueprint -> Route.Blueprint(route.id)
    ArgusRoute.GenerateBlueprint -> Route.GenerateBlueprint
    is ArgusRoute.NewProject -> Route.NewProject(route.blueprintId)
    ArgusRoute.CloneRepository -> Route.CloneRepository
    ArgusRoute.Skills -> Route.Skills
    is ArgusRoute.InstallSkill -> Route.InstallSkill(route.url)
    ArgusRoute.Notifications -> Route.Notifications
    is ArgusRoute.Usage -> Route.Usage
    is ArgusRoute.UsageModel -> Route.UsageModel(route.tab, route.runner, route.model, route.range ?: UsageRange.default)
    ArgusRoute.UsagePrices -> Route.UsagePrices
    ArgusRoute.UsageModels -> Route.UsageModels
    ArgusRoute.RunnerRegistry -> Route.RunnerRegistry
    else -> null
  }

  /** The runtime panel's terminal tab; its owner registers it under this id. */
  const val RUNTIME_TERMINAL = dev.houwert.argus.desktop.runtime.RuntimeTabs.TERMINAL
}
