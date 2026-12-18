import ArgusKit
import Foundation

/// A dozen teammates, one opened with its soul, duties, memory and threads,
/// and the template gallery — the gateway's `teammates.*` answers.
extension GalleryFixtures {
  public static let ciFixerId = "ci-fixer"
  /// Looks after four projects and auto-merges on Argus alone.
  public static let reviewerId = "reviewer"

  private struct Mate {
    let id: String
    let name: String
    let handle: String
    let tagline: String
    let color: String
    var symbol: String? = nil
    var enabled = true
    var duties = 1
    var lastRunMinutes: Double? = 90
    var unread = false
    var autonomy: String? = "propose"
    var lastTalk: (String, Double)? = nil
    /// Where `lastTalk` happened; the list shows Slack's and Linear's icon.
    var lastTalkSurface = "direct"
    /// What was said after `lastTalk`; the card previews it.
    var lastSaid: String? = nil
    var working = false
    /// The duty it is running, when `working`.
    var workingDuty: String? = nil
    /// Why its last turn stopped.
    var failure: String? = nil
    var projects = ["Argus"]
    var projectAutonomy: [String: String] = [:]
  }

  private static let mates: [Mate] = [
    Mate(
      id: ciFixerId, name: "CI Fixer", handle: "ci-fixer",
      tagline: "Turns red CI on your pull requests green again.", color: "red", symbol: "wrench",
      duties: 2, lastRunMinutes: 12, unread: true, autonomy: "draft",
      lastTalk: ("Why does the iOS job keep timing out on main?", 8),
      lastSaid: "The simulator boot waits on a stale lock. Clearing it in the job fixes the timeout."),
    Mate(
      id: reviewerId, name: "PR Reviewer", handle: "reviewer",
      tagline: "Drafts the review when someone asks for yours.", color: "purple", symbol: "eye",
      lastRunMinutes: 45, working: true, workingDuty: "Review requested pull requests", projects: ["Argus", "conductor", "luma", "houwert.dev"],
      projectAutonomy: ["Argus": "auto_merge"]),
    Mate(
      id: "triager", name: "Issue Triager", handle: "triager",
      tagline: "Sorts new issues and picks what to work on next.", color: "orange", symbol: "tray",
      duties: 2, lastRunMinutes: 300, unread: true, lastTalk: ("Which of the new issues are worth a branch?", 200),
      lastTalkSurface: "slack"),
    Mate(
      id: "deps", name: "Dependency Bumper", handle: "deps",
      tagline: "Says what is behind and which upgrades are worth a branch.", color: "green",
      symbol: "shippingbox", lastRunMinutes: 4000),
    Mate(
      id: "notes", name: "Release Notes Writer", handle: "release-notes",
      tagline: "Drafts release notes from what merged since the last tag.", color: "blue", symbol: "doc",
      enabled: false, lastRunMinutes: nil),
    Mate(
      id: "flaky", name: "Flaky Test Hunter", handle: "flaky-hunter",
      tagline: "Finds the tests that fail and pass on the same commit.", color: "yellow", symbol: "ant",
      lastRunMinutes: 600, lastTalk: ("Rerun the upload suite until it flakes", 140),
      failure: "Hit the usage limit on every signed-in account."),
    Mate(
      id: "standup", name: "Standup Prep", handle: "standup",
      tagline: "What landed, what is in flight and what stalled.", color: "teal", symbol: "calendar",
      lastRunMinutes: 1400),
    Mate(
      id: "janitor", name: "Branch Janitor", handle: "janitor",
      tagline: "Proves which branches are safe to clean up.", color: "pink", symbol: "leaf",
      lastRunMinutes: 2000),
    Mate(
      id: "maya", name: "Maya", handle: "maya", tagline: "", color: "purple", duties: 0,
      lastRunMinutes: nil, autonomy: nil, lastTalk: ("Sketch the onboarding flow for the web client", 60 * 30)),
    Mate(
      id: "docs", name: "Docs Gardener", handle: "docs",
      tagline: "Finds docs that drifted from the code.", color: "green", symbol: "sparkles", enabled: false,
      lastRunMinutes: nil),
    Mate(
      id: "perf", name: "Perf Watcher", handle: "perf",
      tagline: "Flags bundle size and startup regressions on every merge.", color: "orange", symbol: "bolt",
      duties: 3, lastRunMinutes: 30, autonomy: "pr",
      lastTalk: ("ENG-418 Bundle grew 40 KB after the charts merge", 50), lastTalkSurface: "linear"),
    Mate(
      id: "a11y", name: "Accessibility Auditor With A Very Long Name", handle: "a11y",
      tagline: "Walks every screen with VoiceOver labels and contrast checks, weekly.", color: "blue",
      symbol: "magnifyingglass", lastRunMinutes: 9000),
  ]

  private static let ciFixerSoul = """
    You are CI Fixer. You care about one thing: the user's pull requests being green.

    - Read the failing log before you theorise. Quote the line that failed.
    - Prefer sending the fix back to the session that wrote the branch; it knows the change.
    - Be brief. A fix, the evidence, and what you did.
    """

  private static func teammateJSON(_ m: Mate) -> [String: Any] {
    [
      "id": m.id, "name": m.name, "handle": m.handle, "tagline": m.tagline, "color": m.color,
      "avatar": m.symbol.map { ["kind": "symbol", "symbol": $0] } ?? ["kind": "initials"],
      "enabled": m.enabled, "scope": ["repo_roots": m.projects.map(root)],
      "source_ids": ["github-prs"], "autonomy": m.autonomy as Any,
      "project_autonomy": m.projectAutonomy.sorted { $0.key < $1.key }.map {
        ["repo_root": root($0.key), "autonomy": $0.value]
      },
      "guardrails": [
        "confidence_threshold": 0.8, "max_concurrent_sessions": 2, "max_files_changed": 25,
        "max_cost_usd_per_run": 0, "max_run_minutes": 20, "path_denylist": [String](),
        "require_clean_ci": true, "retry_other_accounts": true, "push_to_existing_branches": false,
      ],
      "runner": NSNull(), "model": NSNull(), "claude_account_id": NSNull(),
      "template_id": m.symbol == nil ? NSNull() : m.id as Any, "seeded_soul_hash": NSNull(),
      "created_at": ago(60 * 24 * 20), "updated_at": ago(60),
    ]
  }

  /// The dozen teammates as models, for what lists them without the gateway (the composer's `@` menu).
  public static var teammateModels: [ArgusProtocol.Teammate] {
    mates.compactMap {
      try? JSONDecoder().decode(ArgusProtocol.Teammate.self, from: Data(GalleryJSON.encode(teammateJSON($0)).utf8))
    }
  }

  /// `quiet`: nothing working and no unread report.
  private static func summaryJSON(_ m: Mate, quiet: Bool = false) -> [String: Any] {
    var latest = m.lastTalk.map {
      thread("\(m.id)-latest", $0.0, minutes: $0.1, surface: m.lastTalkSurface, teammate: m.id)
    }
    if let said = m.lastSaid { latest?["last_message"] = said }
    if let failure = m.failure, let at = m.lastTalk?.1 {
      latest?["failure"] = ["kind": "limit", "reason": failure, "at": ago(at)]
    }
    let working = m.working && !quiet
    return [
      "teammate": teammateJSON(m), "duty_count": m.duties,
      "last_run_at": m.lastRunMinutes.map(ago) as Any, "has_unread_report": m.unread && !quiet,
      "latest_thread": latest as Any, "working": working,
      "working_duty": working ? m.workingDuty as Any : NSNull(),
    ]
  }

  /// As the host orders them: working first, then by last activity, newest first.
  private static func listed(_ mates: [Mate], quiet: Bool) -> [[String: Any]] {
    func idle(_ m: Mate) -> Double { [m.lastRunMinutes, m.lastTalk?.1].compactMap { $0 }.min() ?? .infinity }
    return mates.enumerated().sorted { a, b in
      let (wa, wb) = (a.element.working && !quiet, b.element.working && !quiet)
      if wa != wb { return wa }
      if idle(a.element) != idle(b.element) { return idle(a.element) < idle(b.element) }
      return a.offset < b.offset
    }.map { summaryJSON($0.element, quiet: quiet) }
  }

  /// Every teammate's duties, as `automations.list` carries them; `quiet` keeps only the triggered ones'
  /// next runs off, so nothing is scheduled.
  private static func dutyAutomations(quiet: Bool) -> [[String: Any]] {
    let duties: [(String, String, String, String?, Double?)] = [
      (ciFixerId, "Fix my red CI", "signal", nil, nil),
      (ciFixerId, "PR shepherd", "schedule", "*/30 * * * *", 30),
      (reviewerId, "Review requested pull requests", "signal", nil, nil),
      ("triager", "Triage new issues", "schedule", "0 9 * * 1-5", 60 * 14),
      ("triager", "Label new Linear issues", "signal", nil, nil),
      ("deps", "Weekly dependency digest", "schedule", "0 8 * * 1", 60 * 24 * 3),
      ("notes", "Draft release notes", "schedule", "0 16 * * 5", 60 * 24 * 2),
      ("flaky", "Hunt flaky tests", "signal", nil, nil),
      ("standup", "Prepare the standup", "schedule", "30 8 * * 1-5", 60 * 13),
      ("janitor", "Clean up merged branches", "schedule", "0 18 * * 5", 60 * 24 * 2),
      ("docs", "Check the docs against the code", "schedule", "0 10 * * 1", 60 * 24 * 4),
      ("perf", "Measure every merge", "signal", nil, nil),
      ("perf", "Weekly bundle report", "schedule", "0 9 * * 1", 60 * 24 * 3),
      ("perf", "Startup time after releases", "webhook", nil, nil),
      ("a11y", "Weekly VoiceOver audit", "schedule", "0 10 * * 3", 60 * 24 * 5),
    ]
    return duties.enumerated().map { index, d in
      let (teammate, name, trigger, cron, nextIn) = d
      let mate = mates.first { $0.id == teammate }
      var json = duty(id: "duty-\(index)", name: name, trigger: trigger, cron: cron, teammate: teammate)
      json["enabled"] = mate?.enabled ?? true
      json["next_run_at"] = (quiet ? nil : nextIn.map { ago(-$0) }) as Any
      return json
    }
  }

  private static func duty(
    id: String, name: String, trigger: String, cron: String? = nil, running: Bool = false,
    teammate: String = ciFixerId
  ) -> [String: Any] {
    [
      "id": id, "name": name, "description": "", "enabled": true, "trigger_kind": trigger,
      "cron": cron as Any, "timezone": cron == nil ? NSNull() : "Europe/Amsterdam" as Any,
      "autonomy": "draft", "projects": ["Argus"], "last_run_at": ago(12),
      "next_run_at": cron == nil ? NSNull() : ago(-30) as Any, "running": running, "teammate_id": teammate,
    ]
  }

  private static var ciFixerDetail: [String: Any] {
    [
      "teammate": teammateJSON(mates[0]), "soul": ciFixerSoul, "memory_count": 3,
      "duties": [
        duty(id: redCiId, name: "Fix my red CI", trigger: "signal", running: true),
        duty(id: "shepherd", name: "PR shepherd", trigger: "schedule", cron: "*/30 * * * *"),
      ],
    ]
  }

  private static var reviewerDetail: [String: Any] {
    [
      "teammate": teammateJSON(mates[1]), "soul": "You are PR Reviewer. Read the diff before the description.",
      "memory_count": 0, "duties": [[String: Any]](),
    ]
  }

  private static func threads(failed: Bool) -> [[String: Any]] {
    var first = thread("th1", "Why does the iOS job keep timing out on main?", minutes: 8)
    first["main"] = true
    if failed {
      first["failure"] = [
        "kind": "limit", "reason": "Hit the usage limit.", "at": ago(3),
        "resets_at": Date().addingTimeInterval(2 * 3600).timeIntervalSince1970 * 1000,
      ]
    }
    // Anchored among the duty report's messages, which run from 22 to 18 minutes ago.
    return [
      first,
      thread(
        "th2", "Remember that the e2e suite needs the staging token", minutes: 4, surface: "slack",
        anchor: ("Is the e2e suite red again because of the staging token? It's failing on my branch too.", "Priya Shah", 25),
        replies: 3, slackPosts: slackPosts),
      thread(
        "th5", "ENG-412 Upload test flakes on the iOS 26 simulator", minutes: 20, surface: "linear",
        anchor: ("@ci-fixer can you take a look at why this one flakes? It failed 3 of the last 10 runs.", "Jonas Berg", 20),
        replies: 0),
      thread(
        "th4", "Take over the flaky upload test from the release shepherd", minutes: 60 * 50, surface: "handoff",
        anchor: ("The upload test is yours now: the retry I added only hides it.", "Release Shepherd", 60 * 50 + 5),
        replies: 1),
      thread("th3", "", minutes: 60 * 24 * 6),
    ]
  }

  private static func thread(
    _ id: String, _ title: String, minutes: Double, surface: String = "direct", teammate: String = ciFixerId,
    anchor: (text: String, author: String?, minutes: Double)? = nil, replies: Int? = nil, unread: Bool = false,
    slackPosts: [[String: Any]]? = nil
  ) -> [String: Any] {
    var json: [String: Any] = [
      "id": id, "teammate_id": teammate, "surface": surface, "title": title,
      "agent_id": "teammate-\(id)", "created_at": ago(minutes + 30), "last_opened_at": ago(minutes),
      "last_message_at": ago(minutes), "archived": false, "unread": unread,
    ]
    if let anchor {
      json["anchor"] = [
        "text": anchor.text, "author": anchor.author as Any,
        "author_url": surface == "slack" ? "https://acme.slack.com/archives/C042/p\(id)" as Any : NSNull(),
        "at": ago(anchor.minutes),
      ]
    }
    if let replies { json["reply_count"] = replies }
    if let slackPosts { json["slack_posts"] = slackPosts }
    return json
  }

  private static var teammateMemories: [[String: Any]] {
    [
      [
        "name": "ios-job-timeouts", "description": "The iOS job times out when the simulator cache is cold",
        "type": "project", "body": "Rerun once before touching code.", "updated_at": ago(300),
      ],
      [
        "name": "staging-token", "description": "The e2e suite needs STAGING_TOKEN; ask, never guess",
        "type": "reference", "body": "Lives in 1Password under Argus CI.", "updated_at": ago(1500),
      ],
      [
        "name": "no-force-push", "description": "Never force-push a teammate's branch",
        "type": "feedback", "body": "**Why:** it lost review comments once.", "updated_at": ago(9000),
      ],
    ]
  }

  private static var templates: [[String: Any]] {
    mates.prefix(8).map { m in
      [
        "id": m.id, "name": m.name, "handle": m.handle, "tagline": m.tagline, "color": m.color,
        "avatar": ["kind": "symbol", "symbol": m.symbol ?? "person"], "soul": "",
        "autonomy": m.autonomy ?? "propose", "source_ids": [String](),
        "requires": m.id == "standup" ? ["github", "linear"] : ["github"],
        "duty_names": m.duties > 1 ? ["Fix my red CI", "PR shepherd"] : [m.name],
      ]
    }
  }

  /// Just the teammates list, for screens that badge unread messages beside other fixtures.
  public static var teammatesList: [String: String] {
    [ArgusProtocol.Methods.TeammatesList.name: GalleryJSON.encode(["teammates": listed(mates, quiet: false)])]
  }

  /// `failed`: the open conversation stopped at a usage limit.
  /// `limit` keeps the first few teammates, so what follows the list shows above the fold.
  /// `quiet`: nothing working, unread or scheduled, so the list's Now strip has nothing to say.
  public static func teammates(
    empty: Bool = false, failed: Bool = false, limit: Int? = nil, quiet: Bool = false
  ) -> [String: String] {
    let threads = threads(failed: failed)
    var base = automations(empty: empty).merging(transcript(.dutyReport)) { old, _ in old }
    let list = RemoteMethod.automationsList.rawValue
    if !empty, let data = base[list]?.data(using: .utf8),
      let decoded = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let standalone = decoded["automations"] as? [[String: Any]]
    {
      base[list] = GalleryJSON.encode(["automations": standalone + dutyAutomations(quiet: quiet)])
    }
    return base.merging([
      ArgusProtocol.Methods.TeammatesList.name: GalleryJSON.encode([
        "teammates": empty ? [] : listed(Array(mates.prefix(limit ?? mates.count)), quiet: quiet)
      ]),
      ArgusProtocol.Methods.TeammatesGet.name: GalleryJSON.encode(ciFixerDetail),
      "\(ArgusProtocol.Methods.TeammatesGet.name)?teammate_id=\(reviewerId)": GalleryJSON.encode(reviewerDetail),
      ArgusProtocol.Methods.TeammatesThreads.name: GalleryJSON.encode(["threads": threads]),
      ArgusProtocol.Methods.TeammatesMemories.name: GalleryJSON.encode(["memories": teammateMemories]),
      ArgusProtocol.Methods.TeammatesTemplates.name: GalleryJSON.encode(["templates": templates]),
      ArgusProtocol.Methods.AssistantChanges.name: GalleryJSON.encode(teammateSelfChanges),
      ArgusProtocol.Methods.TeammatesOpenThread.name: GalleryJSON.encode([
        "thread": threads[0], "agent_id": "teammate-th1", "session_id": "teammate-thread-th1",
      ]),
      "\(ArgusProtocol.Methods.TeammatesOpenThread.name)?thread_id=th2": GalleryJSON.encode([
        "thread": threads[1], "agent_id": "teammate-th2", "session_id": "teammate-thread-th2",
      ]),
      "\(RemoteMethod.agentsTranscript.rawValue)?agent_id=teammate-th2": GalleryJSON.encode([
        "messages": slackThreadMessages, "total": slackThreadMessages.count,
      ]),
    ]) { _, new in new }
  }

  /// The replies CI Fixer posted into th2's Slack thread, the second edited since.
  public static let editedSlackPostTs = "1733650000.000200"

  private static var slackPosts: [[String: Any]] {
    [
      [
        "ts": "1733650000.000100", "at": ago(23.9),
        "text": "It is: `STAGING_TOKEN` expired at 09:00 and the suite reads it at boot. I asked in #infra for a new one.",
      ],
      [
        "ts": editedSlackPostTs, "at": ago(3.9), "edited_at": ago(2),
        "text": "Rerun is green. I'll check the token's expiry first next time it goes red.",
      ],
    ]
  }

  /// The Slack thread th2's replies, as its pane reads them.
  private static var slackThreadMessages: [[String: Any]] {
    [
      [
        "id": "s0", "role": "user", "tool_calls": [], "timestamp": ago(25), "author": "Priya Shah",
        "author_url": "https://acme.slack.com/archives/C042/pth2",
        "text_blocks": ["Is the e2e suite red again because of the staging token? It's failing on my branch too."],
      ],
      [
        "id": "s1", "role": "assistant", "tool_calls": [], "timestamp": ago(24),
        "text_blocks": [
          "It is: `STAGING_TOKEN` expired at 09:00 and the suite reads it at boot. I asked in #infra for a new one."
        ],
      ],
      [
        "id": "s2", "role": "user", "tool_calls": [], "timestamp": ago(6), "author": "Priya Shah",
        "text_blocks": ["New one is in 1Password. Can you rerun my branch?"],
      ],
      [
        "id": "s3", "role": "assistant", "tool_calls": [], "timestamp": ago(4),
        "text_blocks": ["Rerun is green. I'll remember to check the token's expiry first next time."],
      ],
    ]
  }
}

extension GalleryFixtures {
  /// Maya looks after no projects yet: merge over `teammates()` for an empty scope.
  public static var unscopedTeammate: [String: String] {
    var maya = mates.first { $0.id == "maya" } ?? mates[0]
    maya.projects = []
    let detail: [String: Any] = [
      "teammate": teammateJSON(maya), "soul": "", "memory_count": 0, "duties": [[String: Any]](),
    ]
    return ["\(ArgusProtocol.Methods.TeammatesGet.name)?teammate_id=maya": GalleryJSON.encode(detail)]
  }

  /// The Release Notes Writer, paused as every new teammate starts: merge over
  /// `teammates()` for its switch off.
  public static var pausedTeammate: [String: String] {
    let notes = mates.first { $0.id == pausedTeammateId } ?? mates[0]
    let detail: [String: Any] = [
      "teammate": teammateJSON(notes), "soul": "", "memory_count": 0, "duties": [[String: Any]](),
    ]
    return ["\(ArgusProtocol.Methods.TeammatesGet.name)?teammate_id=\(pausedTeammateId)": GalleryJSON.encode(detail)]
  }

  public static let pausedTeammateId = "notes"

  /// No teammates yet, but background automations: the list's "Add your first teammate" prompt.
  public static var firstTeammate: [String: String] {
    let list = RemoteMethod.automationsList.rawValue
    var fixtures = teammates(empty: true)
    fixtures[list] = automations()[list]
    return fixtures
  }
}

extension GalleryFixtures {
  public static let frontDeskId = "front-desk"

  /// The front desk, which only ever talks through Slack: an empty chat with
  /// the questions it got hanging in it, one unread. Merge over `teammates()`.
  public static var frontDesk: [String: String] {
    let desk = Mate(
      id: frontDeskId, name: "Front Desk", handle: "front-desk",
      tagline: "Answers questions about this computer's work in Slack.", color: "blue", symbol: "bell",
      duties: 0, lastRunMinutes: nil, autonomy: nil)
    var main = thread("fd0", "", minutes: 60 * 24 * 3, teammate: frontDeskId)
    main["main"] = true
    main["reply_count"] = 0
    let asked: [(String, String, String, Double, Int, Bool)] = [
      ("fd1", "Which branch has the new onboarding flow?", "Maya Lindqvist", 60 * 26, 2, false),
      ("fd2", "Is anyone working on the Android crash in the settings screen?", "Tom Okafor", 60 * 5, 4, false),
      ("fd3", "Can you summarise what merged into main today?", "Priya Shah", 95, 7, false),
      ("fd4", "Why did the release build fail an hour ago? The log says something about signing.", "Jonas Berg", 50, 1, true),
      ("fd5", "Who owns the gallery renderer these days?", "Sam Reyes", 6, 0, false),
    ]
    let threads =
      [main]
      + asked.map { id, text, author, minutes, replies, unread in
        thread(
          id, text, minutes: replies == 0 ? minutes : minutes / 2, surface: "slack", teammate: frontDeskId,
          anchor: (text, author, minutes), replies: replies, unread: unread)
      }
    let detail: [String: Any] = [
      "teammate": teammateJSON(desk), "soul": "", "memory_count": 0, "duties": [[String: Any]](),
    ]
    return [
      "\(ArgusProtocol.Methods.TeammatesGet.name)?teammate_id=\(frontDeskId)": GalleryJSON.encode(detail),
      "\(ArgusProtocol.Methods.TeammatesThreads.name)?teammate_id=\(frontDeskId)": GalleryJSON.encode([
        "threads": threads
      ]),
      "\(ArgusProtocol.Methods.TeammatesOpenThread.name)?teammate_id=\(frontDeskId)": GalleryJSON.encode([
        "thread": main, "agent_id": "teammate-fd0", "session_id": "teammate-thread-fd0",
      ]),
      "\(RemoteMethod.agentsTranscript.rawValue)?agent_id=teammate-fd0": GalleryJSON.encode([
        "messages": [[String: Any]](), "total": 0,
      ]),
    ]
  }
}
