package dev.houwert.argus.core.routing

/** An `argus://` link in chat, drawn as a pill naming what it points at; tapping it navigates in-app. */
data class EntityLink(
  /** The routing doc's path, query included: what the app's assistant route opener takes. */
  val path: String,
  val kind: Kind,
) {
  enum class Kind {
    Agent, Session, Automation, Run, Teammate, Assistant, PullRequest, Issue, Proposal,
    Blueprint, Device, Settings, Usage, Inbox, Screen;

    /** `pull_request`, as telemetry spells it. */
    val wire: String get() = name.replace(Regex("([a-z])([A-Z])"), "$1_$2").lowercase()
  }

  companion object {
    /** Null for anything but an `argus://` link to a route. */
    fun parse(url: String): EntityLink? {
      val path = ArgusRoute.pathOfDeepLink(url.trim()) ?: return null
      val route = ArgusRoute.parse(path) ?: return null
      return EntityLink(path, kindOf(route))
    }

    fun kindOf(route: ArgusRoute): Kind = when (route) {
      is ArgusRoute.Session -> if (route.agentId == null) Kind.Session else Kind.Agent
      is ArgusRoute.SessionGit, is ArgusRoute.SessionCode -> Kind.Session
      is ArgusRoute.Automation -> if (route.runId == null) Kind.Automation else Kind.Run
      is ArgusRoute.QuickRun -> if (route.runId == null) Kind.Screen else Kind.Run
      is ArgusRoute.AutomationSettings, ArgusRoute.Automations, ArgusRoute.UpcomingRuns, ArgusRoute.DescribeAutomation ->
        Kind.Automation
      is ArgusRoute.Teammate, ArgusRoute.Teammates, ArgusRoute.TeammateGallery, ArgusRoute.DescribeTeammate -> Kind.Teammate
      ArgusRoute.Assistant -> Kind.Assistant
      is ArgusRoute.PullRequest, is ArgusRoute.PullRequestGuide, ArgusRoute.PullRequests -> Kind.PullRequest
      is ArgusRoute.Issues -> Kind.Issue
      is ArgusRoute.Proposal -> Kind.Proposal
      is ArgusRoute.Blueprint, ArgusRoute.Blueprints, ArgusRoute.GenerateBlueprint, is ArgusRoute.NewProject -> Kind.Blueprint
      is ArgusRoute.Device, ArgusRoute.Devices -> Kind.Device
      is ArgusRoute.Usage, is ArgusRoute.UsageModel, ArgusRoute.UsagePrices, ArgusRoute.UsageModels -> Kind.Usage
      is ArgusRoute.Inbox -> Kind.Inbox
      ArgusRoute.Agents -> Kind.Agent
      is ArgusRoute.Settings, ArgusRoute.RunnerRegistry, is ArgusRoute.ProjectSettings -> Kind.Settings
      else -> Kind.Screen
    }
  }
}
