import ArgusCore
import ArgusKit
import Foundation
import Testing

struct ArgusRouteTests {
  @Test(arguments: [
    ("/", ArgusRoute.home),
    ("/agents", .agents),
    ("/runtimes", .runtimes),
    ("/devices", .devices),
    ("/devices/ios/ABC-123", .device(platform: "ios", deviceKey: "ABC-123")),
    ("/devices/android/emulator-5554", .device(platform: "android", deviceKey: "emulator-5554")),
    ("/devices/android/avd%3APixel_9", .device(platform: "android", deviceKey: "avd:Pixel_9")),
    ("/inbox", .inbox()),
    ("/inbox?automation=a1&project=Argus", .inbox(InboxFilter(automationId: "a1", project: "Argus"))),
    ("/inbox?project=", .inbox()),
    ("/inbox/proposals/p1", .proposal(id: "p1")),
    ("/notifications", .notifications),
    ("/sessions/archived", .archivedSessions),
    ("/usage", .usage(.limits)),
    ("/usage/cost", .usage(.cost)),
    ("/usage/tokens", .usage(.tokens)),
    ("/usage/nonsense", .usage(.limits)),
    ("/usage/cost?range=7d", .usage(.cost, range: ._7d)),
    ("/usage/tokens?range=30d", .usage(.tokens)),
    ("/usage/tokens?range=1y", .usage(.tokens)),
    ("/usage?range=7d", .usage(.limits)),
    ("/usage/prices", .usagePrices),
    ("/usage/models", .usageModels),
    ("/usage/models?range=7d", .usageModels),
    ("/usage/cost/models/codex/gpt-5.5", .usageModel(.cost, runner: "codex", model: "gpt-5.5")),
    ("/usage/tokens/models/opencode/openrouter%2Fqwen?range=7d", .usageModel(.tokens, runner: "opencode", model: "openrouter/qwen", range: ._7d)),
    ("/pull-requests", .pullRequests),
    ("/compare/g1", .compareRun(groupId: "g1")),
    ("/issues", .issues()),
    ("/issues/created", .issues(scope: .created)),
    ("/issues/ENG-1", .issues(issue: "ENG-1")),
    ("/issues/subscribed/ENG-1", .issues(scope: .subscribed, issue: "ENG-1")),
    ("/issues/search?q=RTN-9181", .issues(query: "RTN-9181")),
    ("/issues/search?q=%20login%20bug%20", .issues(query: "login bug")),
    ("/issues/search/RTN-9181?q=rtn", .issues(issue: "RTN-9181", query: "rtn")),
    // A search without a term is the plain list.
    ("/issues/search", .issues()),
    ("/issues/search/ENG-1?q=", .issues(issue: "ENG-1")),
    ("/design?url=https%3A%2F%2Ffigma.com%2Fdesign%2Fk%2FA%3Fnode-id%3D1-2", .design(url: "https://figma.com/design/k/A?node-id=1-2")),
    ("/design?url=https%3A%2F%2Ffigma.com%2Fdesign%2Fk&session=s1", .design(url: "https://figma.com/design/k", sessionId: "s1")),
    ("/pull-requests/houwert/argus/42", .pullRequest(repo: "houwert/argus", number: 42)),
    ("/pull-requests/acme/web/app/12", .pullRequest(repo: "acme/web/app", number: 12)),
    ("/blueprints", .blueprints),
    ("/blueprints/new", .blueprint(id: nil)),
    ("/blueprints/generate", .generateBlueprint),
    ("/blueprints/new-project", .newProject(blueprintId: nil)),
    ("/projects/clone", .cloneRepository),
    ("/skills", .skills),
    ("/skills/install", .installSkill()),
    ("/skills/install?url=https%3A%2F%2Fgist.github.com%2Fa%2Fb", .installSkill(url: "https://gist.github.com/a/b")),
    ("/blueprints/new-project?blueprint=b1", .newProject(blueprintId: "b1")),
    ("/blueprints/b1", .blueprint(id: "b1")),
    ("/widgets", .widgets()),
    ("/widgets/templates", .widgets(focus: .templates)),
    ("/widgets/w1", .widgets(focus: .widget(id: "w1"))),
    ("/automations", .automations),
    ("/automations/quick", .quickRun(runId: nil)),
    ("/automations/describe", .describeAutomation),
    ("/automations/upcoming", .upcomingRuns),
    ("/teammates", .teammates),
    ("/teammates/gallery", .teammateGallery),
    ("/teammates/gallery/describe", .describeTeammate),
    ("/teammates/t1", .teammate(id: "t1")),
    ("/teammates/t1/threads/th1", .teammate(id: "t1", page: .chat(threadId: "th1"))),
    ("/teammates/t1/threads/th1?message=m1", .teammate(id: "t1", page: .chat(threadId: "th1", messageId: "m1"))),
    ("/teammates/t1/profile", .teammate(id: "t1", page: .profile)),
    ("/teammates/t1/duties", .teammate(id: "t1", page: .duties)),
    ("/teammates/t1/memory", .teammate(id: "t1", page: .memory)),
    ("/teammates/t1/settings", .teammate(id: "t1", page: .overview)),
    ("/teammates/t1/soul", .teammate(id: "t1", page: .soul)),
    ("/teammates/t1/projects", .teammate(id: "t1", page: .projects)),
    ("/teammates/t1/autonomy", .teammate(id: "t1", page: .autonomy)),
    ("/automations/a1/schedule", .automationSection(id: "a1", section: .schedule)),
    ("/automations/quick/runs/r1", .quickRun(runId: "r1")),
    ("/automations/a1", .automation(id: "a1", runId: nil)),
    ("/automations/a1/runs/r1", .automation(id: "a1", runId: "r1")),
    // The session home is gone; old links open the session's agents.
    ("/sessions/s1", .session(id: "s1", agentId: nil)),
    ("/sessions/s1/home", .session(id: "s1", agentId: nil)),
    ("/sessions/s1/agents", .session(id: "s1", agentId: nil)),
    ("/sessions/s1/agents/a1", .session(id: "s1", agentId: "a1")),
  ])
  func parsesTopLevelRoutes(path: String, route: ArgusRoute) {
    #expect(ArgusRoute(path: path) == route)
  }

  @Test(arguments: [
    ("/sessions/s1/git", GitRoute.working),
    ("/sessions/s1/git/working", .working),
    ("/sessions/s1/git/branch", .branch),
    ("/sessions/s1/git/history", .history),
    ("/sessions/s1/git/stashes", .stashes),
    ("/sessions/s1/git/reflog", .reflog),
    ("/sessions/s1/git/conflicts", .conflicts),
    ("/sessions/s1/git/branches", .branches(nil)),
    ("/sessions/s1/git/branches/main", .branches("main")),
    ("/sessions/s1/git/branches/feature%2Ffoo", .branches("feature/foo")),
    ("/sessions/s1/git/branches/feature/foo", .branches("feature/foo")),
    ("/sessions/s1/git/tags/v1.0", .tags("v1.0")),
    ("/sessions/s1/git/tags", .history),
    ("/sessions/s1/git/submodules", .submodules),
    ("/sessions/s1/git/bisect", .bisect),
    ("/sessions/s1/git/hooks", .hooks),
    ("/sessions/s1/git/compare?left=main&right=feature%2Fx", .compare(left: "main", right: "feature/x")),
    ("/sessions/s1/git/compare", .compare(left: "", right: "")),
    ("/sessions/s1/git/blame?path=src/a%20b.ts&ref=HEAD~1", .blame(path: "src/a b.ts", ref: "HEAD~1")),
    ("/sessions/s1/git/blame?path=README.md", .blame(path: "README.md", ref: nil)),
    ("/sessions/s1/git/blame", .blame(path: nil, ref: nil)),
    ("/sessions/s1/git/settings", .settings),
    ("/sessions/s1/git/pull-requests", .pullRequests),
    ("/sessions/s1/git/actions", .actions(run: nil, job: nil)),
    ("/sessions/s1/git/actions?run=42", .actions(run: 42, job: nil)),
    ("/sessions/s1/git/actions?run=42&job=7", .actions(run: 42, job: 7)),
    ("/sessions/s1/git/actions?job=7", .actions(run: nil, job: nil)),
    ("/sessions/s1/git/actions?run=x", .actions(run: nil, job: nil)),
    (
      "/sessions/s1/git/actions/workflow-file?path=.github/workflows/ci.yml&ref=feature%2Fx",
      .actionsWorkflowFile(path: ".github/workflows/ci.yml", ref: "feature/x")
    ),
    ("/sessions/s1/git/actions/workflow-file", .actionsWorkflowFile(path: "", ref: "")),
    ("/sessions/s1/git/branches-review", .branchesReview),
    ("/sessions/s1/git/interactive-rebase?from=abc123", .interactiveRebase(from: "abc123")),
    ("/sessions/s1/git/timeline", .timeline(turn: nil)),
    ("/sessions/s1/git/timeline?turn=cp-1", .timeline(turn: "cp-1")),
  ])
  func parsesGitRoutes(path: String, view: GitRoute) {
    #expect(ArgusRoute(path: path) == .sessionGit(id: "s1", view: view))
  }

  @Test(arguments: [
    "/nope", "/sessions", "/sessions/s1/git/nope", "/devices/ios", "/devices/ios/a/b", "/pull-requests/a/b/notanumber", "/agents/extra",
    "/issues/created/ENG-1/extra", "/design", "/design?url=", "/design/extra?url=x",
  ])
  func rejectsUnknownPaths(path: String) {
    #expect(ArgusRoute(path: path) == nil)
  }

  @Test(arguments: [
    ArgusRoute.home, .agents, .runtimes, .devices, .device(platform: "android", deviceKey: "avd:P 9"), .inbox(), .inbox(InboxFilter(automationId: "a 1", project: "My App")), .proposal(id: "p 1"), .notifications, .archivedSessions, .usage(.limits), .usage(.cost), .usage(.tokens, range: ._90d),
    .usagePrices, .usageModels, .usageModel(.cost, runner: "claude-code", model: "claude-opus-5-5"),
    .usageModel(.tokens, runner: "opencode", model: "a/b c", range: ._24h),
    .pullRequests, .pullRequest(repo: "o/r", number: 7), .issues(), .issues(scope: .created),
    .issues(issue: "ENG-1"), .issues(scope: .subscribed, issue: "ENG-1"),
    .issues(query: "a&b c"), .issues(issue: "ENG-1", query: "login?"),
    .design(url: "https://www.figma.com/design/k/App?node-id=1-2&t=a+b"), .design(url: "https://figma.com/file/k", sessionId: "s 1"),
    .blueprints, .blueprint(id: nil), .blueprint(id: "b 1"), .generateBlueprint,
    .newProject(blueprintId: nil), .newProject(blueprintId: "b&1"), .cloneRepository, .skills,
    .widgets(), .widgets(focus: .templates), .widgets(focus: .widget(id: "w 1")),
    .installSkill(url: "https://github.com/o/r/tree/main/a b"),
    .automations, .quickRun(runId: nil), .describeAutomation, .upcomingRuns,
    .teammates, .teammateGallery, .describeTeammate, .teammate(id: "t 1"), .teammate(id: "t", page: .chat(threadId: "th&1")), .teammate(id: "t", page: .chat(threadId: "th", messageId: "m&1")),
    .teammate(id: "t", page: .profile), .teammate(id: "t", page: .duties), .teammate(id: "t", page: .memory),
    .teammate(id: "t", page: .overview), .teammate(id: "t", page: .soul), .teammate(id: "t", page: .projects), .teammate(id: "t", page: .autonomy),
    .quickRun(runId: "r"), .automation(id: "a", runId: nil), .automation(id: "a", runId: "r"),
    .automationSection(id: "a 1", section: .instructions), .automationSection(id: "a", section: .memory),
    .session(id: "s", agentId: nil), .session(id: "s", agentId: "a"),
    .sessionGit(id: "s", view: .working), .sessionGit(id: "s", view: .branches(nil)),
    .sessionGit(id: "s", view: .branches("feature/a b")), .sessionGit(id: "s", view: .tags("v1+2")),
    .sessionGit(id: "s", view: .compare(left: "a&b", right: "c=d")),
    .sessionGit(id: "s", view: .blame(path: "dir/f?.swift", ref: "HEAD")),
    .sessionGit(id: "s", view: .blame(path: nil, ref: nil)),
    .sessionGit(id: "s", view: .interactiveRebase(from: "abc")),
    .sessionGit(id: "s", view: .branchesReview),
    .sessionGit(id: "s", view: .timeline(turn: nil)), .sessionGit(id: "s", view: .timeline(turn: "cp 1")),
    .sessionGit(id: "s", view: .actions(run: nil, job: nil)), .sessionGit(id: "s", view: .actions(run: 9, job: nil)),
    .sessionGit(id: "s", view: .actions(run: 9, job: 3)),
    .sessionGit(id: "s", view: .actionsWorkflowFile(path: ".github/workflows/a b.yml", ref: "feature/x&y")),
  ])
  func pathsRoundTrip(route: ArgusRoute) {
    #expect(ArgusRoute(path: route.path) == route, "\(route.path)")
  }

  @Test(arguments: [
    ("general", AutomationSection.instructions), ("playbook", .instructions),
    ("trigger", .schedule), ("start", .schedule),
    ("projects", .scope), ("sources", .scope),
    ("autonomy", .behaviour), ("model", .behaviour), ("reporting", .behaviour),
    ("memory", .memory),
  ])
  func oldAutomationSectionsOpenThePageHoldingThem(segment: String, page: AutomationSection) {
    #expect(ArgusRoute(path: "/automations/a1/\(segment)") == .automationSection(id: "a1", section: page))
    #expect(ArgusRoute.automationSection(id: "a1", section: page).path == "/automations/a1/\(page.rawValue)")
  }

  @Test func designPatternLeavesTheLinkOut() {
    #expect(ArgusRoute.design(url: "https://figma.com/design/k", sessionId: "s").pattern == "/design")
  }

  @Test func actionsPatternLeavesTheRunOut() {
    #expect(ArgusRoute.sessionGit(id: "s", view: .actions(run: 9, job: 3)).pattern == "/sessions/:sessionId/git/actions")
    #expect(GitRoute.actions(run: nil, job: nil).isProjectScope)
  }

  @Test func workflowFilePatternLeavesThePathOut() {
    #expect(
      ArgusRoute.sessionGit(id: "s", view: .actionsWorkflowFile(path: ".github/workflows/ci.yml", ref: "main")).pattern
        == "/sessions/:sessionId/git/actions/workflow-file")
    #expect(GitRoute.actionsWorkflowFile(path: "", ref: "").isProjectScope)
  }

  @Test func usageTabsAreTheirOwnPatterns() {
    #expect(ArgusRoute.usage(.limits).pattern == "/usage")
    #expect(ArgusRoute.usage(.cost).pattern == "/usage/cost")
    #expect(ArgusRoute.usage(.tokens).path == "/usage/tokens")
    #expect(ArgusRoute.issues(scope: .created, query: "login bug").path == "/issues/search?q=login%20bug")
    #expect(ArgusRoute.usage(.cost, range: ._24h).path == "/usage/cost?range=24h")
    #expect(ArgusRoute.usage(.cost, range: ._24h).pattern == "/usage/cost")
    #expect(ArgusRoute.usageModel(.tokens, runner: "codex", model: "m").pattern == "/usage/tokens/models/:runner/:model")
    #expect(ArgusRoute.usagePrices.pattern == "/usage/prices")
    #expect(ArgusRoute.usageModels.pattern == "/usage/models")
    #expect(ArgusRoute.widgets().pattern == "/widgets")
    #expect(ArgusRoute.widgets(focus: .templates).pattern == "/widgets/templates")
    #expect(ArgusRoute.widgets(focus: .widget(id: "w1")).pattern == "/widgets/:widgetId")
    // `models` is a tab's child only under cost or tokens, never a tab itself.
    #expect(ArgusRoute(path: "/usage/models/codex/m") == nil)
    #expect(ArgusRoute(path: "/usage/cost/models/codex/models") == .usageModel(.cost, runner: "codex", model: "models"))
    #expect(ArgusRoute(path: "/usage/limits/models/codex/m") == nil)
  }

  @Test func deepLinksReadTheHostAsThePathsFirstSegment() {
    let url = URL(string: "argus://sessions/s1/git/compare?left=main&right=dev&host=mini")!
    #expect(ArgusRoute(deepLink: url) == .sessionGit(id: "s1", view: .compare(left: "main", right: "dev")))
    #expect(ArgusLocation(deepLink: url)?.host == "mini")
    #expect(ArgusRoute(deepLink: URL(string: "https://sessions/s1")!) == nil)
  }

  @Test func locationsCarryTheFocusedHost() {
    let remote = ArgusLocation(path: "/sessions/s1/agents?host=box")
    #expect(remote == ArgusLocation(route: .session(id: "s1", agentId: nil), host: "box"))
    #expect(ArgusLocation(path: "/agents")?.host == nil)
    #expect(ArgusLocation(path: "/agents?host=")?.host == nil)
    #expect(ArgusLocation(route: .agents, host: "local").host == nil)
    #expect(ArgusLocation(route: .agents, host: "box").path == "/agents?host=box")
    let git = ArgusLocation(route: .sessionGit(id: "s", view: .compare(left: "a", right: "b")), host: "box")
    #expect(git.path == "/sessions/s/git/compare?left=a&right=b&host=box")
    #expect(ArgusLocation(path: git.path) == git)
  }

  @Test func patternsNeverCarryIds() {
    #expect(ArgusRoute.sessionGit(id: "secret", view: .branches("secret-branch")).pattern
      == "/sessions/:sessionId/git/branches/:branchName")
    #expect(ArgusRoute.sessionGit(id: "s", view: .blame(path: "secret.txt", ref: nil)).pattern
      == "/sessions/:sessionId/git/blame")
    #expect(ArgusRoute.issues(scope: .created, issue: "ENG-1").pattern == "/issues/created/:issue")
    #expect(ArgusRoute.issues().pattern == "/issues")
    #expect(ArgusRoute.issues(scope: .created, query: "secret").pattern == "/issues/search")
    #expect(ArgusRoute.issues(issue: "ENG-1", query: "secret").pattern == "/issues/search/:issue")
  }

  @Test func aDeviceRouteIsTheDevicesScreenWithAPattern() {
    let route = ArgusRoute.device(platform: "ios", deviceKey: "U1")
    #expect(route.isDevices && ArgusRoute.devices.isDevices && !ArgusRoute.agents.isDevices)
    #expect(route.pattern == "/devices/:platform/:deviceKey")
  }

  @Test(arguments: [
    ("/pull-requests/acme/web/12?tab=checks", PullRequestTab?.some(.checks)),
    ("/pull-requests/acme/web/12?tab=commits", .commits),
    ("/pull-requests/acme/web/12?tab=files", .files),
    ("/pull-requests/acme/web/12", nil),
    ("/pull-requests/acme/web/12?tab=overview", nil),
    ("/pull-requests/g/sub/proj/7?tab=checks", .checks),
  ])
  func readsThePullRequestTab(path: String, tab: PullRequestTab?) throws {
    let route = try #require(ArgusRoute(path: path))
    #expect(route.pullRequestTab == tab)
    #expect(route.pattern == "/pull-requests/:owner/:repo/:number")
    #expect(ArgusRoute(path: route.path) == route)
  }

  @Test func readsACheckRunOnTheChecksTab() throws {
    let path = "/pull-requests/acme/web/12?tab=checks&run=91&job=7"
    let route = try #require(ArgusRoute(path: path))
    #expect(route == .pullRequest(repo: "acme/web", number: 12, tab: .checks, run: 91, job: 7))
    #expect(route.pullRequestRun?.run == 91)
    #expect(route.pullRequestRun?.job == 7)
    #expect(route.path == path)
    #expect(ArgusRoute(path: "/pull-requests/acme/web/12?tab=files&run=91")?.pullRequestRun == nil)
    #expect(ArgusRoute(path: "/pull-requests/acme/web/12?tab=checks&job=7") == .pullRequest(repo: "acme/web", number: 12, tab: .checks))
  }

  @Test func pullRequestPathNamesItsTabOnlyWhenSet() {
    #expect(ArgusRoute.pullRequest(repo: "acme/web", number: 12).path == "/pull-requests/acme/web/12")
    #expect(ArgusRoute.pullRequest(repo: "acme/web", number: 12, tab: .checks).path == "/pull-requests/acme/web/12?tab=checks")
  }

  @Test func pullRequestReferenceOpensOnChecks() {
    let reference = EntityReference(.pullRequest(repo: "acme/web", number: 12), path: "/pull-requests/acme/web/12?state=open", label: "#12")
    #expect(reference.opening(.checks).path == "/pull-requests/acme/web/12?tab=checks")
    #expect(reference.opening(.checks).key == reference.key)
    let session = EntityReference(.session(id: "s1"), label: "")
    #expect(session.opening(.checks).path == session.path)
  }
}
