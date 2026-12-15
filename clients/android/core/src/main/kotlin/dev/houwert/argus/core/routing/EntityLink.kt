package dev.houwert.argus.core.routing

/**
 * An `argus://` link in chat, drawn as a pill naming what it points at; tapping it navigates in-app,
 * except an [Kind.ExternalIssue], which opens [externalUrl] in the browser.
 */
data class EntityLink(
  /** The routing doc's path, query included: what the app's assistant route opener takes. */
  val path: String,
  val kind: Kind,
  /** A GitHub or GitLab issue's `http(s)` URL; set only on [Kind.ExternalIssue]. */
  val externalUrl: String? = null,
) {
  enum class Kind {
    Agent, Session, Commit, Branch, Automation, Run, Teammate, Assistant, PullRequest, Issue, Proposal,
    Blueprint, Device, Settings, Usage, Inbox, Screen, ExternalIssue,
    /** A GitHub Actions run: a live card, opened in a session's Actions route or on GitHub. */
    CiRun;

    /** `pull_request`, as telemetry spells it. */
    val wire: String get() = name.replace(Regex("([a-z])([A-Z])"), "$1_$2").lowercase()
  }

  /** The ids a card-kind link names; null for any other link. */
  val reference: EntityReference? get() = EntityReference.ciRun(path) ?: ArgusRoute.parse(path)?.let { EntityReference.of(path, it) }

  /** A pull request link's `?state=` (`open`, `draft`, `merged`, `closed`), for its pill's icon; null otherwise. */
  val pullRequestState: String?
    get() = if (kind != Kind.PullRequest) null else splitPath(path).second["state"]?.lowercase()?.takeIf { it in PULL_REQUEST_STATES }

  /** An external issue's `?state=` (`open`, `closed`), for its pill's icon; null otherwise. */
  val issueState: String?
    get() = if (kind != Kind.ExternalIssue) null else splitPath(path).second["state"]?.lowercase()?.takeIf { it in ISSUE_STATES }

  companion object {
    /** Most cards drawn under one message; the rest are counted. */
    const val MAX_REFERENCE_CARDS = 6

    val PULL_REQUEST_STATES = listOf("open", "draft", "merged", "closed")
    val ISSUE_STATES = listOf("open", "closed")

    /** Null for anything but an `argus://` link to a route, or to an issue on GitHub or GitLab. */
    fun parse(url: String): EntityLink? {
      val path = ArgusRoute.pathOfDeepLink(url.trim()) ?: return null
      if (path == EXTERNAL_ISSUE || path.startsWith("$EXTERNAL_ISSUE?")) return external(path)
      if (path.startsWith("/actions/")) return EntityReference.ciRun(path)?.let { EntityLink(path, Kind.CiRun) }
      val route = ArgusRoute.parse(path) ?: return null
      return EntityLink(path, kindOf(route))
    }

    private const val EXTERNAL_ISSUE = "/external/issue"

    // Only the web: a `file:` or `javascript:` URL in a PR body must never be opened.
    private fun external(path: String): EntityLink? {
      val url = splitPath(path).second["url"] ?: return null
      val uri = runCatching { java.net.URI(url) }.getOrNull() ?: return null
      if (uri.scheme?.lowercase() !in setOf("http", "https") || uri.host.isNullOrEmpty()) return null
      return EntityLink(path, Kind.ExternalIssue, url)
    }

    fun kindOf(route: ArgusRoute): Kind = when (route) {
      is ArgusRoute.Session -> if (route.agentId == null) Kind.Session else Kind.Agent
      is ArgusRoute.SessionGit -> when (val view = route.view) {
        is GitRoute.Commit -> Kind.Commit
        is GitRoute.Branches -> if (view.name != null) Kind.Branch else Kind.Session
        is GitRoute.Actions -> if (view.run != null) Kind.CiRun else Kind.Session
        else -> Kind.Session
      }
      is ArgusRoute.SessionCode -> Kind.Session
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

    private val CODE = Regex("(^|\\n)(```|~~~)[\\s\\S]*?(?:\\n\\2[^\\n]*(?=\\n|$)|$)|(`+)[^`]*?\\3")
    private val LINK = Regex("(?<!!)\\[([^\\]\\n]*)\\]\\((argus://[^)\\s]+)\\)", RegexOption.IGNORE_CASE)

    /**
     * The card-kind `argus://` links in [markdown], each once, in the order they first appear. Links
     * inside code don't count; [exclude] drops the one whose screen this message is already on.
     */
    fun extract(markdown: String, exclude: (EntityReference) -> Boolean = { false }): List<EntityReference> =
      extractLabelled(markdown, exclude).map { it.first }

    /** [extract], each with its first link's text: the card's fallback label. */
    fun extractLabelled(markdown: String, exclude: (EntityReference) -> Boolean = { false }): List<Pair<EntityReference, String>> {
      val text = CODE.replace(markdown) { m -> m.groupValues[1].padEnd(m.value.length, ' ') }
      val seen = HashSet<String>()
      return LINK.findAll(text).mapNotNull { match -> parse(match.groupValues[2])?.reference?.let { it to match.groupValues[1] } }
        .filter { (ref) -> !exclude(ref) && seen.add(ref.key) }
        .toList()
    }
  }
}

/** What a reference card looks its entity up by. */
sealed interface EntityReference {
  val path: String
  val kind: EntityLink.Kind
  /** Two links to the same thing make one card. */
  val key: String

  data class Agent(override val path: String, val sessionId: String, val agentId: String) : EntityReference {
    override val kind get() = EntityLink.Kind.Agent
    override val key get() = "agent:$agentId"
  }

  data class Session(override val path: String, val sessionId: String) : EntityReference {
    override val kind get() = EntityLink.Kind.Session
    override val key get() = "session:$sessionId"
  }

  data class Proposal(override val path: String, val proposalId: String) : EntityReference {
    override val kind get() = EntityLink.Kind.Proposal
    override val key get() = "proposal:$proposalId"
  }

  /** [repo] is `owner/repo`, or a GitLab project's group path. */
  data class PullRequest(override val path: String, val repo: String, val number: Int) : EntityReference {
    override val kind get() = EntityLink.Kind.PullRequest
    override val key get() = "pullRequest:${repo.lowercase()}#$number"
  }

  data class Issue(override val path: String, val identifier: String) : EntityReference {
    override val kind get() = EntityLink.Kind.Issue
    override val key get() = "issue:$identifier"
  }

  data class Run(override val path: String, val automationId: String?, val runId: String) : EntityReference {
    override val kind get() = EntityLink.Kind.Run
    override val key get() = "run:$runId"
  }

  /** A GitHub Actions run; [repo] (`owner/repo`) is null for the session route, whose [sessionId] names it. */
  data class CiRun(override val path: String, val repo: String?, val sessionId: String?, val runId: Long) : EntityReference {
    override val kind get() = EntityLink.Kind.CiRun
    override val key get() = "ciRun:$runId"
  }

  companion object {
    private val ISSUE = Regex("^[A-Za-z][A-Za-z0-9]*-\\d+$")

    /** The reference [route] names when it's of a card kind. */
    fun of(path: String, route: ArgusRoute): EntityReference? = when (route) {
      is ArgusRoute.Session -> route.agentId?.let { Agent(path, route.id, it) } ?: Session(path, route.id)
      is ArgusRoute.SessionCode -> Session(path, route.id)
      is ArgusRoute.SessionGit -> when (EntityLink.kindOf(route)) {
        EntityLink.Kind.Session -> Session(path, route.id)
        EntityLink.Kind.CiRun -> (route.view as? GitRoute.Actions)?.run?.let { CiRun(path, null, route.id, it) }
        else -> null
      }
      is ArgusRoute.Proposal -> Proposal(path, route.id)
      is ArgusRoute.PullRequest -> pullRequest(path, route.repo, route.number)
      is ArgusRoute.PullRequestGuide -> pullRequest(path, route.repo, route.number)
      is ArgusRoute.Issues -> route.issue?.takeIf { ISSUE.matches(it) }?.let { Issue(path, it.uppercase()) }
      is ArgusRoute.Automation -> route.runId?.let { Run(path, route.id, it) }
      is ArgusRoute.QuickRun -> route.runId?.let { Run(path, null, it) }
      else -> null
    }

    private val NUMBER = Regex("^\\d+$")

    /** `/actions/<owner>/<repo>/runs/<id>`, which is a link but no route; null for anything else. */
    fun ciRun(path: String): CiRun? {
      val parts = splitPath(path).first.split('/').filter { it.isNotEmpty() }
      if (parts.size != 5 || parts[0] != "actions" || parts[3] != "runs" || !NUMBER.matches(parts[4])) return null
      return parts[4].toLongOrNull()?.let { CiRun(path, "${parts[1]}/${parts[2]}", null, it) }
    }

    private fun pullRequest(path: String, repo: String, number: Int) =
      if (number > 0 && repo.split('/').size >= 2) PullRequest(path, repo, number) else null
  }
}

/** A shell command that waits on CI, as an agent runs it: what its card shows. */
sealed interface WatchedCi {
  val repo: String?

  data class Run(override val repo: String?, val runId: Long) : WatchedCi

  /** [number] null: the session branch's pull request. */
  data class Checks(override val repo: String?, val number: Int?) : WatchedCi

  companion object {
    private val SPLIT = Regex("\\s*(?:&&|\\|\\||;|\\|)\\s*")
    private val WORD = Regex("\"[^\"]*\"|'[^']*'|\\S+")
    private val REPO = Regex("^[\\w.-]+/[\\w.-]+$")
    private val NUMBER = Regex("^\\d+$")

    /**
     * `gh run watch <id>` or `gh pr checks [<n>] --watch`, with `-R owner/repo` or the session's
     * repository; null for any other command or a `gh run watch` with no id.
     */
    fun parse(command: String): WatchedCi? {
      val first = command.trim().split(SPLIT).firstOrNull().orEmpty()
      val words = WORD.findAll(first).map { it.value.removeSurrounding("\"").removeSurrounding("'") }.toList()
      if (words.firstOrNull() != "gh") return null
      var repo: String? = null
      var watch = false
      val rest = ArrayList<String>()
      var i = 1
      while (i < words.size) {
        val w = words[i]
        when {
          w == "-R" || w == "--repo" -> repo = words.getOrNull(++i)
          w.startsWith("--repo=") -> repo = w.removePrefix("--repo=")
          w == "--watch" -> watch = true
          // `--interval 10`, `-i 10`: skip the flag's value too.
          w.startsWith("-") -> if ((w == "--interval" || w == "-i") && NUMBER.matches(words.getOrNull(i + 1).orEmpty())) i++
          else -> rest += w
        }
        i++
      }
      if (repo != null && !REPO.matches(repo)) return null
      val group = rest.getOrNull(0)
      val verb = rest.getOrNull(1)
      val target = rest.getOrNull(2)
      if (group == "run" && verb == "watch" && target != null && NUMBER.matches(target)) {
        return target.toLongOrNull()?.let { Run(repo, it) }
      }
      if (group == "pr" && verb == "checks" && watch) {
        if (target == null) return Checks(repo, null)
        return if (NUMBER.matches(target)) target.toIntOrNull()?.let { Checks(repo, it) } else null
      }
      return null
    }
  }
}
