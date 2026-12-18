import ArgusKit
import Foundation

/// A screen as `docs/routing.md` spells it: the Mac's window route, and what the
/// phone reads `argus://` links and names its screens through.
public enum ArgusRoute: Hashable, Sendable {
  case home
  /// `/agents`: every agent across every session.
  case agents
  /// `/runtimes`: every run command's terminal across every session.
  case runtimes
  /// `/devices`: every simulator, emulator and browser the host knows.
  case devices
  /// `/devices/:platform/:deviceKey`: the devices screen with one device's details open.
  case device(platform: String, deviceKey: String)
  /// `/sessions/:sessionId/agents`, optionally focused on one agent tab.
  case session(id: String, agentId: String?)
  /// `/sessions/:sessionId/git/:gitView`.
  case sessionGit(id: String, view: GitRoute)
  /// `/sessions/:sessionId/code?path=&line=`: the code view, on a file and 1-based line.
  case sessionCode(id: String, path: String?, line: Int?)
  /// `/compare/:groupId`: a compare run's slots side by side.
  case compareRun(groupId: String)
  /// `/pull-requests`: the PRs of interest across open projects.
  case pullRequests
  /// `/issues[/<scope>][/<IDENTIFIER>]`: your open Linear issues in a scope
  /// (bare is assigned), optionally with one open as a full page.
  /// `/issues/search[/<IDENTIFIER>]?q=`: a search of the whole workspace instead; the
  /// scope stays on the route, off the URL, so clearing the search returns to it.
  case issues(scope: ArgusProtocol.LinearIssueScope = .assigned, issue: String? = nil, query: String? = nil)
  /// `/design?url=&session=`: a Figma frame in the design viewer, for a session when it has one.
  case design(url: String, sessionId: String? = nil)
  /// `/pull-requests/:owner/:repo/:number[?tab=checks|commits|files]`; `repo` is `owner/repo`, no tab the Overview.
  /// `?tab=checks&run=&job=`: a check's Actions run open on the Checks tab, on its job.
  case pullRequest(repo: String, number: Int, tab: PullRequestTab? = nil, run: Int? = nil, job: Int? = nil)
  /// `/pull-requests/:owner/:repo/:number/guide`: the pull request's review guide.
  case pullRequestGuide(repo: String, number: Int)
  /// `/automations`: every automation on this host.
  case automations
  /// `/automations/quick`, or one ad-hoc run under it.
  case quickRun(runId: String?)
  /// `/automations/describe`: draft an automation from a sentence.
  case describeAutomation
  /// `/automations/upcoming`: the next runs of every automation and duty.
  case upcomingRuns
  /// `/automations/:automationId`, or one of its runs.
  case automation(id: String, runId: String?)
  /// `/automations/:automationId/:section`: one page of its settings.
  case automationSection(id: String, section: AutomationSection)
  /// `/teammates`: the named agents on this host.
  case teammates
  /// `/assistant`: the Argus assistant's chat, full window.
  case assistant
  /// `/teammates/gallery`: starting teammates to pick from.
  case teammateGallery
  /// `/teammates/gallery/describe`: a teammate drafted from a sentence, its first duty with it.
  case describeTeammate
  /// `/teammates/:teammateId[/threads/:threadId|/settings|/profile|/soul|/projects|/autonomy|/duties|/memory]`.
  case teammate(id: String, page: TeammatePage = .chat(threadId: nil))
  /// `/blueprints`: this computer's recipes for new projects.
  case blueprints
  /// `/blueprints/:blueprintId`, or `/blueprints/new` for a new one (prefilled
  /// from a generated draft when there is one).
  case blueprint(id: String?)
  /// `/blueprints/generate`: pick projects to draft a blueprint from.
  case generateBlueprint
  /// `/blueprints/new-project?blueprint=`: a new project from a blueprint.
  case newProject(blueprintId: String?)
  /// `/projects/clone`: clone a repository from a URL into a new project.
  case cloneRepository
  /// `/widgets`: this computer's custom widgets and the templates; `/widgets/templates`
  /// scrolled to the templates, `/widgets/:widgetId` with that widget's row highlighted.
  case widgets(focus: WidgetsFocus? = nil)
  /// `/skills`: the skills the runners load on this computer, user and project.
  case skills
  /// `/skills/install?url=`: install a skill, from a link when one is given.
  case installSkill(url: String? = nil)
  /// `/inbox?automation=&project=`: proposals, work waiting for review, failed
  /// runs, optionally narrowed to one automation and/or project.
  case inbox(InboxFilter = .all)
  /// `/inbox/proposals/:proposalId`.
  case proposal(id: String)
  /// `/notifications`: warnings and errors.
  case notifications
  /// `/sessions/archived`: archived sessions, to open or restore.
  case archivedSessions
  /// `/usage` (plan limits), `/usage/cost` or `/usage/tokens`, with `?range=`
  /// on the last two; nil is the default 30 days and stays off the URL.
  case usage(UsageTab, range: ArgusProtocol.UsageRange? = nil)
  /// `/usage/:tab/models/:runner/:model?range=`: one model's detail under Cost or Tokens.
  case usageModel(UsageTab, runner: String, model: String, range: ArgusProtocol.UsageRange? = nil)
  /// `/usage/prices`: the model price editor.
  case usagePrices
  /// `/usage/models`: which models Usage counts or leaves out.
  case usageModels

  public static let issueSearchSegment = "search"

  /// `/issues`, `/issues/<scope>` or `/issues/search`, never the term.
  public static func issuesBase(scope: ArgusProtocol.LinearIssueScope, query: String?) -> String {
    if query != nil { return "/issues/\(issueSearchSegment)" }
    return scope == .assigned ? "/issues" : "/issues/\(scope.rawValue)"
  }

  public var sessionId: String? {
    switch self {
    case .session(let id, _), .sessionGit(let id, _), .sessionCode(let id, _, _): id
    default: nil
    }
  }

  /// The inbox, filtered or not.
  public var isInbox: Bool {
    if case .inbox = self { return true }
    return false
  }

  public var isDevices: Bool {
    switch self {
    case .devices, .device: true
    default: false
    }
  }

  public var agentId: String? {
    if case .session(_, let agentId) = self { return agentId }
    return nil
  }

  /// A pull request's detail screen, and whether it's on its Guide tab.
  public var pullRequestDetail: (repo: String, number: Int, guide: Bool)? {
    switch self {
    case .pullRequest(let repo, let number, _, _, _): (repo, number, false)
    case .pullRequestGuide(let repo, let number): (repo, number, true)
    default: nil
    }
  }

  /// The tab a pull request route names; nil on the Overview and anywhere else.
  public var pullRequestTab: PullRequestTab? {
    if case .pullRequest(_, _, let tab, _, _) = self { return tab }
    return nil
  }

  /// The check's Actions run, and its job, a pull request route opens on its Checks tab.
  public var pullRequestRun: (run: Int, job: Int?)? {
    if case .pullRequest(_, _, .checks, let run?, let job) = self { return (run, job) }
    return nil
  }

  /// The Skills screen, or its install sheet.
  public var isSkills: Bool {
    switch self {
    case .skills, .installSkill: true
    default: false
    }
  }

  /// Any of the blueprint screens.
  public var isBlueprints: Bool {
    switch self {
    case .blueprints, .blueprint, .generateBlueprint, .newProject: true
    default: false
    }
  }

  public var gitView: GitRoute? {
    if case .sessionGit(_, let view) = self { return view }
    return nil
  }

  /// The route pattern, never the ids — what telemetry may see.
  public var pattern: String {
    switch self {
    case .home: "/"
    case .agents: "/agents"
    case .runtimes: "/runtimes"
    case .devices: "/devices"
    case .device: "/devices/:platform/:deviceKey"
    case .session: "/sessions/:sessionId/agents"
    case .sessionGit(_, let view): "/sessions/:sessionId/git/\(view.segment)"
    case .sessionCode: "/sessions/:sessionId/code"
    case .compareRun: "/compare/:groupId"
    case .pullRequests: "/pull-requests"
    case .pullRequest: "/pull-requests/:owner/:repo/:number"
    case .pullRequestGuide: "/pull-requests/:owner/:repo/:number/guide"
    case .issues(let scope, let issue, let query):
      Self.issuesBase(scope: scope, query: query) + (issue == nil ? "" : "/:issue")
    case .design: "/design"
    case .automations: "/automations"
    case .quickRun(let runId): runId == nil ? "/automations/quick" : "/automations/quick/runs/:runId"
    case .describeAutomation: "/automations/describe"
    case .upcomingRuns: "/automations/upcoming"
    case .automation(_, let runId):
      runId == nil ? "/automations/:automationId" : "/automations/:automationId/runs/:runId"
    case .automationSection(_, let section): "/automations/:automationId/\(section.rawValue)"
    case .teammates: "/teammates"
    case .assistant: "/assistant"
    case .teammateGallery: "/teammates/gallery"
    case .describeTeammate: "/teammates/gallery/describe"
    case .teammate(_, let page): "/teammates/:teammateId" + page.patternSuffix
    case .blueprints: "/blueprints"
    case .blueprint(let id): id == nil ? "/blueprints/new" : "/blueprints/:blueprintId"
    case .generateBlueprint: "/blueprints/generate"
    case .newProject: "/blueprints/new-project"
    case .cloneRepository: "/projects/clone"
    case .widgets(let focus):
      switch focus {
      case nil: "/widgets"
      case .templates: "/widgets/templates"
      case .widget: "/widgets/:widgetId"
      }
    case .skills: "/skills"
    case .installSkill: "/skills/install"
    case .inbox: "/inbox"
    case .proposal: "/inbox/proposals/:proposalId"
    case .notifications: "/notifications"
    case .archivedSessions: "/sessions/archived"
    case .usage(let tab, _): tab == .limits ? "/usage" : "/usage/\(tab.rawValue)"
    case .usageModel(let tab, _, _, _): "/usage/\(tab.rawValue)/models/:runner/:model"
    case .usagePrices: "/usage/prices"
    case .usageModels: "/usage/models"
    }
  }
}

/// What the Widgets screen brings into view.
public enum WidgetsFocus: Hashable, Sendable {
  /// Scrolled to the templates, where the phones' intro sheet sends Browse templates.
  case templates
  /// One widget's row, highlighted: where a widget without a link of its own opens.
  case widget(id: String)

  public static let templatesSegment = "templates"
}

/// Which of a teammate's pages is showing. Each is a route of its own.
public enum TeammatePage: Hashable, Sendable {
  /// The newest conversation, or one in particular; `messageId` scrolls it to that
  /// message once loaded (`?message=`, the front desk's "Sent to @handle").
  case chat(threadId: String?, messageId: String? = nil)
  /// Its settings: a row per page on phones, the first page on the Mac.
  case overview
  /// Name, handle and look.
  case profile
  case soul
  /// The projects it looks after, and its autonomy in each.
  case projects
  /// Its autonomy and guardrails.
  case autonomy
  case duties
  case memory

  /// The pages its settings list, in order; the conversation is not one.
  public static let settings: [TeammatePage] = [.profile, .soul, .projects, .autonomy, .duties, .memory]

  public var segment: String? {
    switch self {
    case .chat: nil
    case .overview: "settings"
    case .profile: "profile"
    case .soul: "soul"
    case .projects: "projects"
    case .autonomy: "autonomy"
    case .duties: "duties"
    case .memory: "memory"
    }
  }

  var patternSuffix: String {
    switch self {
    case .chat(let threadId, _): threadId == nil ? "" : "/threads/:threadId"
    default: "/" + (segment ?? "")
    }
  }
}

/// One page of an automation's settings, in the order they are listed.
public enum AutomationSection: String, CaseIterable, Hashable, Sendable {
  /// Name, description, playbook and extra instructions.
  case instructions
  /// The trigger, then Before Each Run (precheck, conversation carry-over).
  case schedule
  /// Projects and signal sources.
  case scope
  /// Autonomy and guardrails, runner and model, reporting.
  case behaviour
  case memory

  /// A segment from before the pages were regrouped opens the page that holds it now.
  public init?(segment: String) {
    if let page = AutomationSection(rawValue: segment) {
      self = page
      return
    }
    switch segment {
    case "general", "playbook": self = .instructions
    case "trigger", "start": self = .schedule
    case "projects", "sources": self = .scope
    case "autonomy", "model", "reporting": self = .behaviour
    default: return nil
    }
  }
}
