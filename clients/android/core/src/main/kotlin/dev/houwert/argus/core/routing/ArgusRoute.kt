package dev.houwert.argus.core.routing

import dev.houwert.argus.core.stores.InboxFilter
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.core.usage.default
import dev.houwert.argus.kit.protocol.generated.LinearIssueScope
import dev.houwert.argus.kit.protocol.generated.UsageRange

/**
 * A screen as `docs/routing.md` spells it. The single source of truth for which screen shows:
 * navigate by [path], read it back with [ArgusRoute.parse]. Equality is structural, so "which item
 * is selected" is a route comparison.
 */
sealed interface ArgusRoute {
  data object Home : ArgusRoute
  /** `/agents`: every agent across every session. */
  data object Agents : ArgusRoute
  /** `/runtimes`: every run command's terminal across every session. */
  data object Runtimes : ArgusRoute
  /** `/devices`: every simulator, emulator and browser the host knows. */
  data object Devices : ArgusRoute
  /** `/devices/:platform/:deviceKey`: the devices screen with one device's details open. */
  data class Device(val platform: String, val deviceKey: String) : ArgusRoute
  /** `/sessions/:sessionId/agents`, optionally focused on one agent tab. */
  data class Session(val id: String, override val agentId: String? = null) : ArgusRoute
  /** `/sessions/:sessionId/git/:gitView`. */
  data class SessionGit(val id: String, val view: GitRoute) : ArgusRoute
  /** `/sessions/:sessionId/code?path=&line=`: the code view, on a file and 1-based line. */
  data class SessionCode(val id: String, val filePath: String? = null, val line: Int? = null) : ArgusRoute
  /** `/compare/:groupId`: a compare run's slots side by side. */
  data class CompareRun(val groupId: String) : ArgusRoute
  /** `/pull-requests`: the PRs of interest across open projects. */
  data object PullRequests : ArgusRoute
  /**
   * `/issues[/<scope>][/<IDENTIFIER>]`, or `/issues/search[/<IDENTIFIER>]?q=` while searching. The
   * scope stays on the route, off the URL, so clearing the search returns to it.
   */
  data class Issues(
    val scope: LinearIssueScope = LinearIssueScope.assigned,
    val issue: String? = null,
    val query: String? = null,
  ) : ArgusRoute
  /** `/design?url=&session=`: a Figma frame in the design viewer, for [session] when it has one. */
  data class Design(val url: String, val session: String? = null) : ArgusRoute
  /**
   * `/pull-requests/:owner/:repo/:number[?tab=checks|commits|files[&run=&job=]]`; [repo] is
   * `owner/repo` (or a nested GitLab path), [tab] null is the overview. [run] (only on Checks) is a
   * check's Actions run open beside the list, [job] (only with [run]) the job it opens on.
   */
  data class PullRequest(
    val repo: String,
    val number: Int,
    val tab: PullRequestRouteTab? = null,
    val run: Long? = null,
    val job: Long? = null,
  ) : ArgusRoute
  /** `/pull-requests/:owner/:repo/:number/guide`: the pull request's review guide. */
  data class PullRequestGuide(val repo: String, val number: Int) : ArgusRoute
  /** `/automations`: every automation on this host. */
  data object Automations : ArgusRoute
  /** `/automations/quick`, or one ad-hoc run under it. */
  data class QuickRun(val runId: String? = null) : ArgusRoute
  /** `/automations/describe`: draft an automation from a sentence. */
  data object DescribeAutomation : ArgusRoute
  /** `/automations/upcoming`: the next runs of every automation and teammate duty. */
  data object UpcomingRuns : ArgusRoute
  /** `/automations/:automationId`, or one of its runs. */
  data class Automation(val id: String, val runId: String? = null) : ArgusRoute
  /** `/automations/:automationId/:section`: one page of its settings. */
  data class AutomationSettings(val id: String, val section: AutomationSection) : ArgusRoute
  /** `/teammates`: the named agents on this host. */
  data object Teammates : ArgusRoute
  /** `/assistant`: the Argus assistant's chat; a sheet on the phone. */
  data object Assistant : ArgusRoute
  /** `/teammates/gallery`: starting teammates to pick from. */
  data object TeammateGallery : ArgusRoute

  /** `/teammates/gallery/describe`: draft a teammate from a sentence. */
  data object DescribeTeammate : ArgusRoute
  /** `/teammates/:teammateId[/threads/:threadId|/profile|/soul|/projects|/autonomy|/duties|/memory]`. */
  data class Teammate(val id: String, val page: TeammatePage = TeammatePage.Chat(null)) : ArgusRoute
  /** `/blueprints`: this computer's recipes for new projects. */
  data object Blueprints : ArgusRoute
  /** `/blueprints/:blueprintId`, or `/blueprints/new` when [id] is null. */
  data class Blueprint(val id: String? = null) : ArgusRoute
  /** `/blueprints/generate`: pick projects to draft a blueprint from. */
  data object GenerateBlueprint : ArgusRoute
  /** `/blueprints/new-project?blueprint=`: a new project from a blueprint. */
  data class NewProject(val blueprintId: String? = null) : ArgusRoute
  /** `/projects/clone`: clone a repository from a URL into a new project. */
  data object CloneRepository : ArgusRoute
  /** `/skills`: the skills the runners load on this computer, user and project. */
  data object Skills : ArgusRoute
  /** `/widgets`, `/widgets/templates` or `/widgets/:widgetId`: this computer's custom widgets, then the templates. */
  data class Widgets(val focus: WidgetsFocus = WidgetsFocus.None) : ArgusRoute
  /** `/skills/install?url=`: install a skill, from a link when one is given. */
  data class InstallSkill(val url: String? = null) : ArgusRoute
  /** `/inbox?automation=&project=`: proposals, work waiting for review, failed runs. */
  data class Inbox(val filter: InboxFilter = InboxFilter.all) : ArgusRoute
  /** `/inbox/proposals/:proposalId`. */
  data class Proposal(val id: String) : ArgusRoute
  /** `/notifications`: warnings and errors. */
  data object Notifications : ArgusRoute
  /** `/sessions/archived`: archived sessions, to open or restore. */
  data object ArchivedSessions : ArgusRoute
  /** `/usage`, `/usage/cost` or `/usage/tokens`, `?range=` on the last two; null is the default 30 days. */
  data class Usage(val tab: UsageTab, val range: UsageRange? = null) : ArgusRoute
  /** `/usage/:tab/models/:runner/:model?range=`: one model's detail under Cost or Tokens. */
  data class UsageModel(val tab: UsageTab, val runner: String, val model: String, val range: UsageRange? = null) :
    ArgusRoute
  /** `/usage/prices`: the model price editor. */
  data object UsagePrices : ArgusRoute
  /** `/usage/models`: which models Usage counts or leaves out. */
  data object UsageModels : ArgusRoute
  /** `/settings/accounts/registry`: add agents from the ACP Registry as runners. */
  data object RunnerRegistry : ArgusRoute
  /** `/settings[/:page]`: Settings, on one of its pages. A window of its own on the desktop. */
  data class Settings(val page: String? = null) : ArgusRoute
  /** `/projects/settings?repo=`: a project's settings sheet (Windows and Linux). */
  data class ProjectSettings(val repoRoot: String) : ArgusRoute
  /** `/onboarding`: prerequisites and the first project (Windows and Linux). */
  data object Onboarding : ArgusRoute

  /** A pull request's detail screen, and whether it's on its Guide tab. */
  data class PullRequestDetail(val repo: String, val number: Int, val guide: Boolean)

  /** A check's Actions run open on a pull request's Checks tab, on [job] when set. */
  data class PullRequestRun(val run: Long, val job: Long?)

  /** The path this route is at, without `?host=`; [ArgusRoute.parse] reads it back. */
  val path: String get() = routePath(this)

  val sessionId: String?
    get() = when (this) {
      is Session -> id
      is SessionGit -> id
      is SessionCode -> id
      else -> null
    }

  /** The inbox, filtered or not. */
  val isInbox: Boolean get() = this is Inbox

  val isDevices: Boolean get() = this == Devices || this is Device

  /** The agent tab a session route is focused on. */
  val agentId: String? get() = null

  val pullRequestDetail: PullRequestDetail?
    get() = when (this) {
      is PullRequest -> PullRequestDetail(repo, number, guide = false)
      is PullRequestGuide -> PullRequestDetail(repo, number, guide = true)
      else -> null
    }

  val pullRequestRun: PullRequestRun?
    get() {
      val route = this as? PullRequest ?: return null
      val run = route.run?.takeIf { route.tab == PullRequestRouteTab.Checks } ?: return null
      return PullRequestRun(run, route.job)
    }

  /** Any of the blueprint screens. */
  val isBlueprints: Boolean
    get() = this == Blueprints || this is Blueprint || this == GenerateBlueprint || this is NewProject

  val gitView: GitRoute? get() = (this as? SessionGit)?.view

  /** The route pattern, never the ids: what telemetry may see. */
  val pattern: String
    get() = when (this) {
      Home -> "/"
      Agents -> "/agents"
      Runtimes -> "/runtimes"
      Devices -> "/devices"
      is Device -> "/devices/:platform/:deviceKey"
      is Session -> "/sessions/:sessionId/agents"
      is SessionGit -> "/sessions/:sessionId/git/${view.segment}"
      is SessionCode -> "/sessions/:sessionId/code"
      is CompareRun -> "/compare/:groupId"
      PullRequests -> "/pull-requests"
      is PullRequest -> "/pull-requests/:owner/:repo/:number"
      is PullRequestGuide -> "/pull-requests/:owner/:repo/:number/guide"
      is Issues -> issuesBase(scope, query) + if (issue == null) "" else "/:issue"
      is Design -> "/design"
      Automations -> "/automations"
      is QuickRun -> if (runId == null) "/automations/quick" else "/automations/quick/runs/:runId"
      DescribeAutomation -> "/automations/describe"
      UpcomingRuns -> "/automations/upcoming"
      is Automation -> if (runId == null) "/automations/:automationId" else "/automations/:automationId/runs/:runId"
      is AutomationSettings -> "/automations/:automationId/${section.rawValue}"
      Teammates -> "/teammates"
      Assistant -> "/assistant"
      TeammateGallery -> "/teammates/gallery"
      DescribeTeammate -> "/teammates/gallery/describe"
      is Teammate -> "/teammates/:teammateId" + page.patternSuffix
      Blueprints -> "/blueprints"
      is Blueprint -> if (id == null) "/blueprints/new" else "/blueprints/:blueprintId"
      GenerateBlueprint -> "/blueprints/generate"
      is NewProject -> "/blueprints/new-project"
      CloneRepository -> "/projects/clone"
      Skills -> "/skills"
      is InstallSkill -> "/skills/install"
      is Widgets -> when (focus) {
        WidgetsFocus.None -> "/widgets"
        WidgetsFocus.Templates -> "/widgets/templates"
        is WidgetsFocus.Widget -> "/widgets/:widgetId"
      }
      is Inbox -> "/inbox"
      is Proposal -> "/inbox/proposals/:proposalId"
      Notifications -> "/notifications"
      ArchivedSessions -> "/sessions/archived"
      is Usage -> if (tab == UsageTab.Limits) "/usage" else "/usage/${tab.rawValue}"
      is UsageModel -> "/usage/${tab.rawValue}/models/:runner/:model"
      UsagePrices -> "/usage/prices"
      UsageModels -> "/usage/models"
      RunnerRegistry -> "/settings/accounts/registry"
      is Settings -> if (page == null) "/settings" else "/settings/:page"
      is ProjectSettings -> "/projects/settings"
      Onboarding -> "/onboarding"
    }

  companion object {
    const val ISSUE_SEARCH_SEGMENT = "search"

    /** `/issues`, `/issues/<scope>` or `/issues/search`, never the term. */
    fun issuesBase(scope: LinearIssueScope, query: String?): String = when {
      query != null -> "/issues/$ISSUE_SEARCH_SEGMENT"
      scope == LinearIssueScope.assigned -> "/issues"
      else -> "/issues/${scope.rawValue}"
    }

    /** The route at [path] (query included, `?host=` ignored); null for one no screen owns. */
    fun parse(path: String): ArgusRoute? = parseRoute(path)

    /** `argus://sessions/abc/agents`: the host part is the path's first segment. */
    fun fromDeepLink(url: String): ArgusRoute? = pathOfDeepLink(url)?.let(::parse)

    /** `argus://sessions/abc/agents?x=1` → `/sessions/abc/agents?x=1`; null for another scheme. */
    fun pathOfDeepLink(url: String): String? = deepLinkPath(url)

    /** A known range other than the default; anything else reads as the default. */
    fun usageRange(raw: String?): UsageRange? =
      UsageRange.entries.firstOrNull { it.rawValue == raw }?.takeIf { it != UsageRange.default }

    /** `?a=1&b=2` from the items that have a value; empty when none do. */
    fun query(vararg items: Pair<String, String?>): String = queryString(items.toList())

    /** One path segment, percent-encoded so `/`, `?`, `#`, `&` and `=` survive. */
    fun encode(segment: String): String = encodeSegment(segment)

    /** The path and its query items; a malformed query reads as none. */
    fun split(raw: String): Pair<String, Map<String, String>> = splitPath(raw)
  }
}

/** Which of a teammate's pages is showing. Each is a route of its own. */
sealed interface TeammatePage {
  /**
   * The newest conversation, or one in particular; `?message=` scrolls it to that message once it
   * has loaded (only with a thread, as `SessionCode`'s line only comes with a path).
   */
  data class Chat(val threadId: String? = null, val messageId: String? = null) : TeammatePage
  /** Its settings: a row per page. */
  data object Overview : TeammatePage
  /** Name, handle and look. */
  data object Profile : TeammatePage
  data object Soul : TeammatePage
  /** The projects it looks after, and its autonomy in each. */
  data object Projects : TeammatePage
  /** Its autonomy and guardrails. */
  data object Autonomy : TeammatePage
  data object Duties : TeammatePage
  data object Memory : TeammatePage

  /** The path segment of a settings page; null for the conversation. */
  val segment: String?
    get() = when (this) {
      is Chat -> null
      Overview -> "settings"
      Profile -> "profile"
      Soul -> "soul"
      Projects -> "projects"
      Autonomy -> "autonomy"
      Duties -> "duties"
      Memory -> "memory"
    }

  val patternSuffix: String
    get() = when (this) {
      is Chat -> if (threadId == null) "" else "/threads/:threadId"
      else -> "/$segment"
    }

  companion object {
    /** The pages its settings list, in order; the conversation is not one. */
    val settings: List<TeammatePage> = listOf(Profile, Soul, Projects, Autonomy, Duties, Memory)
  }
}

/** One page of an automation's settings, in the order they are listed. */
enum class AutomationSection(val rawValue: String) {
  /** Name, description, playbook and extra instructions. */
  Instructions("instructions"),
  /** The trigger, then Before Each Run (precheck, conversation carry-over). */
  Schedule("schedule"),
  /** Projects and signal sources. */
  Scope("scope"),
  /** Autonomy and guardrails, runner and model, reporting. */
  Behaviour("behaviour"),
  Memory("memory");

  companion object {
    fun fromRaw(raw: String): AutomationSection? = entries.firstOrNull { it.rawValue == raw }

    /** A segment from before the pages were regrouped opens the page that holds it now. */
    fun fromSegment(segment: String): AutomationSection? = fromRaw(segment) ?: when (segment) {
      "general", "playbook" -> Instructions
      "trigger", "start" -> Schedule
      "projects", "sources" -> Scope
      "autonomy", "model", "reporting" -> Behaviour
      else -> null
    }
  }
}

/** A route plus the machine it reads from: `?host=<id>` on any path. Null host is this one. */
class ArgusLocation(val route: ArgusRoute, host: String? = null) {
  val host: String? = host?.takeIf { it != LOCAL_HOST }

  val path: String
    get() {
      val base = route.path
      val host = host ?: return base
      return base + (if ('?' in base) "&" else "?") + "host=" + ArgusRoute.encode(host)
    }

  override fun equals(other: Any?): Boolean = other is ArgusLocation && other.route == route && other.host == host

  override fun hashCode(): Int = 31 * route.hashCode() + (host?.hashCode() ?: 0)

  override fun toString(): String = "ArgusLocation($path)"

  companion object {
    /** The host this app runs beside; never issued as a device id, so it can't collide. */
    const val LOCAL_HOST = "local"

    fun parse(path: String): ArgusLocation? {
      val route = ArgusRoute.parse(path) ?: return null
      return ArgusLocation(route, ArgusRoute.split(path).second["host"]?.takeIf { it.isNotEmpty() })
    }

    fun fromDeepLink(url: String): ArgusLocation? = ArgusRoute.pathOfDeepLink(url)?.let(::parse)
  }
}

/** A pull request route's `?tab=`, the screen's tab it opens on; the overview has none. */
enum class PullRequestRouteTab(val rawValue: String) {
  Checks("checks"), Commits("commits"), Files("files");

  companion object {
    fun fromRaw(raw: String?): PullRequestRouteTab? = entries.firstOrNull { it.rawValue == raw }
  }
}

/** What the Widgets screen scrolls to: the top, the templates, or one widget's row. */
sealed interface WidgetsFocus {
  data object None : WidgetsFocus
  data object Templates : WidgetsFocus
  data class Widget(val id: String) : WidgetsFocus
}
