package dev.houwert.argus.app.navigation

import dev.houwert.argus.core.git.ReviewGuideTarget
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.kit.protocol.generated.RemoteGitBranch
import dev.houwert.argus.kit.protocol.generated.UsageRange
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Every screen a stack can push, as the iPhone's `Route`. One case per screen,
 * carrying exactly what that screen needs to load itself, so a notification
 * or deep link can build a destination without knowing anything else.
 *
 * Adding a screen: add a case here, then its branch in [RouteScreen]. Fields
 * must be serializable: a route travels through the NavHost as JSON.
 */
@Serializable
sealed interface Route {
  @Serializable data object Pair : Route
  @Serializable data class Computer(val deviceId: String) : Route
  @Serializable data object Projects : Route
  /** Every agent across projects, as the desktop's `/agents`. */
  @Serializable data object Agents : Route
  @Serializable data class Project(val repoRoot: String, val name: String) : Route
  /** One session: its agents as tabs, its tools in a details sheet. */
  @Serializable data class Session(val id: String, val label: String, val repoRoot: String) : Route
  /** The start composer on a new worktree; null opens on the last active project. */
  @Serializable data class NewSession(val repoRoot: String? = null) : Route
  @Serializable data class CompareRun(val groupId: String) : Route
  /** Archived sessions, to open or restore. */
  @Serializable data object ArchivedSessions : Route
  /** The session screen, opened on one agent before its session is known. */
  @Serializable data class Agent(val id: String, val label: String) : Route
  @Serializable data class StoppedAgent(val historyId: String, val repoRoot: String, val label: String, val branch: String, val runnerSessionId: String) : Route
  @Serializable data class Changes(val sessionId: String, val label: String) : Route
  @Serializable data class Timeline(val sessionId: String, val label: String) : Route
  @Serializable data class TurnChanges(val sessionId: String, val label: String, val checkpointId: String) : Route
  /** One changed file's diff; [mode] is the Changes screen's `branch`, `working`, `turn` or `turn:<checkpoint>`. */
  @Serializable data class FileDiff(val sessionId: String, val path: String, val mode: String) : Route
  /** One session file, read-only; [source] is where it was opened from (`chat_link`, `changes`, `quick_open`, `search`, `link`). */
  @Serializable data class File(val sessionId: String, val path: String, val line: Int? = null, val source: String) : Route
  @Serializable data class QuickOpen(val sessionId: String, val label: String) : Route
  @Serializable data class FileSearch(val sessionId: String, val label: String) : Route
  @Serializable data class Terminals(val sessionId: String, val label: String) : Route
  @Serializable data class Terminal(val id: String, val label: String) : Route
  @Serializable data class McpServers(val agentId: String) : Route
  @Serializable data class Stashes(val sessionId: String, val label: String) : Route
  /** The session's repository's GitHub Actions runs. */
  @Serializable data class Actions(val sessionId: String, val label: String) : Route
  @Serializable data class ActionRun(val sessionId: String, val runId: Long, val label: String) : Route
  /** One job's log; [label] is the job's name. */
  /** A workflow file at [ref], a run's head commit. */
  @Serializable data class ActionWorkflowFile(val sessionId: String, val path: String, val ref: String) : Route
  @Serializable data class ActionJob(val sessionId: String, val runId: Long, val jobId: Long, val label: String) : Route
  @Serializable data class Branches(val sessionId: String, val repoRoot: String, val label: String) : Route
  @Serializable data class Branch(val sessionId: String, val repoRoot: String, val branch: RemoteGitBranch) : Route
  @Serializable data class Commit(val sessionId: String, val hash: String, val subject: String) : Route
  @Serializable data class BranchCompare(val sessionId: String, val left: String, val right: String) : Route
  @Serializable data object Devices : Route
  /** One live mirrored device; [platform] is the wire's `ios` or `android`. */
  @Serializable data class Device(val id: String, val platform: String, val name: String, val isTv: Boolean) : Route
  @Serializable data object Inbox : Route
  @Serializable data class Proposal(val id: String) : Route
  @Serializable data object PullRequests : Route
  @Serializable data object Issues : Route
  @Serializable data class Issue(val ref: String) : Route
  @Serializable data class Design(val url: String, val sessionId: String? = null) : Route
  /** [guide]: opened on its Guide tab (`/pull-requests/…/guide` on the desktop). */
  @Serializable data class PullRequest(
    val repo: String,
    val number: Int,
    val label: String,
    val guide: Boolean = false,
    /** The tab it opens on, as the route's `?tab=` says; null is the overview. */
    val tab: String? = null,
    /** A check's Actions run (`?tab=checks&run=&job=`): beside the list on the desktop, its own screen on a phone. */
    val run: Long? = null,
    val job: Long? = null,
  ) : Route
  /** A session's or pull request's review guide. */
  @Serializable data class ReviewGuide(val target: ReviewGuideTarget, val label: String) : Route
  /** Background automations: the ones no teammate owns; under the Teammates tab. */
  @Serializable data object Automations : Route
  @Serializable data class Automation(val id: String, val label: String) : Route
  /** One settings page of an automation, by its `AutomationSection` raw value. */
  @Serializable data class AutomationSection(val id: String, val label: String, val section: String) : Route
  @Serializable data object QuickRun : Route
  /** Null id creates a new automation. */
  @Serializable data class AutomationEditor(val id: String? = null, val label: String) : Route
  @Serializable data object DescribeAutomation : Route
  /** Describe it, then hand the draft to a new teammate. */
  @Serializable data object DescribeTeammate : Route
  /** The next runs of every automation and teammate duty. */
  @Serializable data object UpcomingRuns : Route
  @Serializable data class Run(val id: String, val label: String) : Route
  /** The named agents on this computer; the Teammates tab's root. */
  @Serializable data object Teammates : Route
  /** Starting teammates to pick from. */
  @Serializable data object TeammateGallery : Route
  /** Talking to a teammate; a null [threadId] is its newest conversation. */
  @Serializable data class Teammate(val id: String, val label: String, val threadId: String? = null, val messageId: String? = null) : Route
  /** A teammate's settings: one row per page. */
  @Serializable data class TeammateSettings(val id: String, val label: String) : Route
  /** Its profile, soul, projects or autonomy page, by the page's path segment. */
  @Serializable data class TeammateSection(val id: String, val label: String, val page: String) : Route
  @Serializable data class TeammateDuties(val id: String, val label: String) : Route
  @Serializable data class TeammateMemory(val id: String, val label: String) : Route
  @Serializable data object Blueprints : Route
  /** This computer's custom widgets, then the templates; scrolled to [templates] or with [widgetId]'s row marked. */
  @Serializable data class Widgets(val widgetId: String? = null, val templates: Boolean = false) : Route
  @Serializable data class Blueprint(val id: String? = null) : Route
  @Serializable data object GenerateBlueprint : Route
  @Serializable data class NewProject(val blueprintId: String? = null) : Route
  /** Clone a repository from a URL into a new project on the computer. */
  @Serializable data object CloneRepository : Route
  /** The skills the runners load on the computer. */
  @Serializable data object Skills : Route
  /** Install a skill, from a link when one is given. */
  @Serializable data class InstallSkill(val url: String? = null) : Route
  /** Agents, sessions and teammates by name. */
  @Serializable data class Search(val query: String = "") : Route
  @Serializable data object Settings : Route
  /** One Settings sub-page, by its `SettingsPane` raw value. */
  @Serializable data class SettingsPage(val pane: String) : Route
  @Serializable data object Notifications : Route
  @Serializable data object Computers : Route
  /** One of the connected computer's integrations, by its `IntegrationKind` wire name, to connect or disconnect. */
  @Serializable data class Integration(val kind: String) : Route
  @Serializable data object Account : Route
  @Serializable data object AddComputer : Route
  @Serializable data object ClaudeAccounts : Route
  /** Agents from the ACP Registry, to add as runners. */
  @Serializable data object RunnerRegistry : Route
  @Serializable data object Usage : Route
  /** One model's detail under Cost or Tokens, as the desktop's `/usage/:tab/models/:runner/:model`. */
  @Serializable data class UsageModel(val tab: UsageTab, val runner: String, val model: String, val range: UsageRange) : Route
  @Serializable data object UsagePrices : Route
  @Serializable data object UsageModels : Route
  /** The phone's fifth tab: every destination without a tab of its own. */
  @Serializable data object More : Route

  companion object {
    private val json = Json { ignoreUnknownKeys = true }

    fun encode(route: Route): String = json.encodeToString(serializer(), route)

    fun decode(text: String): Route? = runCatching { json.decodeFromString(serializer(), text) }.getOrNull()
  }
}
