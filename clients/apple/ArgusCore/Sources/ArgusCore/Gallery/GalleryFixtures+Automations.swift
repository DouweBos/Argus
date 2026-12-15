import ArgusKit
import Foundation

/// Automations, runs, proposals and the inbox, in both wire shapes: the
/// gateway's (`automations.*`, `proposals.*`) and the Mac catalog's
/// (`proposals_list`, `automation_runs_list`), built from the same records.
extension GalleryFixtures {
  private static var now: Double { Date().timeIntervalSince1970 * 1000 }

  public static let triageId = "triage"
  public static let redCiId = "red-ci"
  public static let deployHookId = "deploy-hook"
  /// On, on a trigger, and never run: the Overview's first-run card.
  public static let neverRunId = "pr-review"

  private struct Automation {
    let id: String
    let name: String
    let description: String
    var enabled = true
    var trigger = "schedule"
    var cron: String? = "0 9 * * 1-5"
    var autonomy: String? = "propose"
    var projects: [String] = ["Argus"]
    var running = false
  }

  private static let automationRecords: [Automation] = [
    Automation(
      id: triageId, name: "Triage new GitHub issues",
      description: "Reads every issue opened since the last run and proposes the ones worth picking up.",
      projects: ["Argus", "conductor"], running: true),
    Automation(
      id: "deps", name: "Weekly dependency digest",
      description: "Lists outdated packages and the breaking changes between them.",
      cron: "0 8 * * 1", autonomy: "draft", projects: ["react-native-client", "web-tv-client"]),
    Automation(
      id: "flaky", name: "Nightly flaky test hunt", description: "Reruns the suite and files what flaked.",
      cron: "0 2 * * *", autonomy: "pr", projects: ["Argus"]),
    Automation(
      id: "release", name: "Release notes draft", description: "", enabled: false, trigger: "manual",
      cron: nil, autonomy: nil, projects: ["Argus"]),
    Automation(
      id: "linear",
      name: "Groom the Linear backlog for the react-native-client team every other Monday morning",
      description:
        "Closes stale issues, merges duplicates and asks for repro steps where an issue has none, "
        + "so planning starts from a backlog that reflects reality.",
      cron: "30 9 * * 1", projects: ["react-native-client"]),
    Automation(
      id: "branches", name: "Clean up merged branches", description: "Deletes local branches already on main.",
      trigger: "once", cron: nil, autonomy: "auto_merge", projects: GalleryJSON.someProjects),
    Automation(
      id: redCiId, name: "Fix my red CI",
      description: "Reads the failing job's log when one of my pull requests goes red and pushes a fix.",
      trigger: "signal", cron: nil, autonomy: "pr", projects: ["Argus", "conductor"]),
    Automation(
      id: deployHookId, name: "Smoke-test every deploy",
      description: "Called by the deploy pipeline; clicks through the staging site and reports what broke.",
      trigger: "webhook", cron: nil, projects: ["web-tv-client"]),
    Automation(
      id: "reviews", name: "PR review reminders", description: "Nudges pull requests idle for two days.",
      cron: "0 14 * * 1-5", projects: ["Argus", "Maestro", "luma"]),
    Automation(
      id: neverRunId, name: "Review requested pull requests",
      description: "Reads a pull request when your review is requested and proposes comments worth leaving.",
      trigger: "signal", cron: nil, projects: ["Argus"]),
    Automation(
      id: "a11y", name: "Accessibility audit", description: "Checks new screens against the VoiceOver checklist.",
      enabled: false, cron: "0 10 * * 5", autonomy: "draft", projects: ["iOS-App"]),
  ]

  private static func automationJSON(_ a: Automation) -> [String: Any] {
    var json: [String: Any] = [
      "id": a.id, "name": a.name, "description": a.description, "enabled": a.enabled,
      "trigger_kind": a.trigger, "timezone": "Europe/Amsterdam", "projects": a.projects,
      "running": a.running,
    ]
    if a.id != neverRunId { json["last_run_at"] = ago(45) }
    if let cron = a.cron { json["cron"] = cron }
    if a.trigger == "once" { json["run_at"] = "2026-11-12T09:00" }
    if let autonomy = a.autonomy { json["autonomy"] = autonomy }
    if a.enabled, a.trigger == "schedule" || a.trigger == "once" { json["next_run_at"] = now + 14 * 3_600_000 }
    return json
  }

  private struct Run {
    let id: String
    let automation: String
    let status: String
    let ago: Double
    var minutes: Double = 6
    var cost: Double? = 0.38
    var error: String?
    var unread = false
    var read = true
    var quick = false
    var reason = "schedule"
    var label = "Scheduled"
    /// The issue or PR one event fired it for.
    var item: String?
    var preview: String?
    var conversation: String?
  }

  private static let runRecords: [Run] = [
    Run(id: "r-triage-1", automation: triageId, status: "running", ago: 3, cost: nil, reason: "manual", label: "Run Now"),
    Run(
      id: "r-deps-1", automation: "deps", status: "succeeded", ago: 90, minutes: 11, cost: 1.24, unread: true,
      read: false, preview: "14 packages behind; react-native 0.81 → 0.83 needs the new architecture flag.",
      conversation: "continued"),
    Run(
      id: "r-flaky-1", automation: "flaky", status: "failed", ago: 380, minutes: 20, cost: 2.02,
      error: "Usage limit reached on every signed-in Claude account. The run stopped at 20 minutes.",
      read: false),
    Run(
      id: "r-triage-2", automation: triageId, status: "succeeded", ago: 1440, cost: 0.42,
      preview: "Three issues worth picking up; two duplicates closed."),
    Run(
      id: "r-quick-1", automation: "quick", status: "succeeded", ago: 30, minutes: 4, cost: 0.19, unread: true,
      read: false, quick: true, reason: "manual", label: "Run Now",
      preview: "Argus: 23 commits, conductor: 4. Nothing landed on luma."),
    Run(
      id: "r-quick-2", automation: "quick", status: "failed", ago: 200, minutes: 1, cost: 0.02,
      error: "The playbook asked for Linear, which isn't connected on this computer.", quick: true,
      reason: "manual", label: "Run Now"),
    Run(id: "r-linear-1", automation: "linear", status: "cancelled", ago: 2880, minutes: 2, cost: 0.05),
    Run(id: "r-reviews-1", automation: "reviews", status: "skipped", ago: 3000, minutes: 0, cost: nil),
    Run(id: "r-triage-3", automation: triageId, status: "succeeded", ago: 2900, cost: 0.51),
    Run(
      id: "r-triage-4", automation: triageId, status: "skipped", ago: 4320, minutes: 0, cost: nil,
      error: "Skipped — the precheck exited with code 1.\nNo issues opened since the last run."),
    Run(
      id: "r-red-ci-1", automation: redCiId, status: "succeeded", ago: 160, minutes: 9, cost: 0.88,
      reason: "ci_failed houwert/argus#412", label: "CI failed", item: "houwert/argus#412",
      preview: "Pushed a fix: the snapshot test read the wrong timezone."),
  ] + triageHistory

  /// A month of weekday mornings behind the newest four, so the run strip is full.
  private static let triageHistory: [Run] = (0..<26).map { day in
    let ago = Double(5 + day) * 1440
    switch day {
    case 6:
      return Run(
        id: "r-triage-h\(day)", automation: triageId, status: "failed", ago: ago, minutes: 3, cost: 0.12,
        error: "gh: authentication required. Run gh auth login on this computer.")
    case 15:
      return Run(
        id: "r-triage-h\(day)", automation: triageId, status: "failed", ago: ago, minutes: 30, cost: 1.90,
        error: "The run passed its 30 minute limit and was stopped.")
    case 11:
      return Run(
        id: "r-triage-h\(day)", automation: triageId, status: "skipped", ago: ago, minutes: 0, cost: nil,
        error: "Skipped — the precheck exited with code 1.\nNo issues opened since the last run.")
    default:
      let proposals = [2, 0, 3, 1, 1, 4, 2][day % 7]
      return Run(
        id: "r-triage-h\(day)", automation: triageId, status: "succeeded", ago: ago,
        minutes: Double(4 + (day * 7) % 9), cost: 0.3 + Double((day * 13) % 40) / 100,
        preview: proposals == 0
          ? "Nothing new worth picking up."
          : "\(proposals) proposal\(proposals == 1 ? "" : "s"); one duplicate closed.")
    }
  }

  private static func name(of automationId: String) -> String {
    automationRecords.first { $0.id == automationId }?.name ?? "Summarise the week"
  }

  private static func gatewayRun(_ r: Run) -> [String: Any] {
    var json: [String: Any] = [
      "id": r.id, "automation_id": r.automation, "automation_name": name(of: r.automation),
      "is_quick": r.quick, "status": r.status, "trigger_reason": r.reason, "trigger_label": r.label,
      "started_at": ago(r.ago), "unread_report": r.unread, "report_read": r.read,
    ]
    if let item = r.item { json["trigger_item"] = item }
    // A skipped run never got as far as a session.
    if r.status != "skipped" {
      json["host_session_id"] = "s-\(r.id)"
      json["host_agent_id"] = "a-\(r.id)"
    }
    if r.status != "running" { json["finished_at"] = ago(r.ago - r.minutes) }
    if let cost = r.cost { json["cost_usd"] = cost }
    if let error = r.error { json["error"] = error }
    if let preview = r.preview { json["report_preview"] = preview }
    if let conversation = r.conversation { json["conversation"] = conversation }
    return json
  }

  private static func catalogRun(_ r: Run) -> [String: Any] {
    var json: [String: Any] = [
      "id": r.id, "automation_id": r.automation, "status": r.status, "trigger_reason": r.reason,
      "started_at": ago(r.ago), "report_read": r.read, "feedback": [],
      "host_session_id": "s-\(r.id)", "host_agent_id": "a-\(r.id)",
    ]
    if r.status != "running" { json["finished_at"] = ago(r.ago - r.minutes) }
    if let cost = r.cost { json["cost_usd"] = cost }
    if let error = r.error { json["error"] = error }
    if let preview = r.preview { json["report_markdown"] = preview }
    if r.quick {
      json["scratch"] = [
        "name": "Summarise the week", "playbook": "Summarise what landed on each project this week.",
        "scope": ["repo_roots": [root("Argus")]], "source_ids": [], "guardrails": guardrailsJSON,
      ]
    }
    return json
  }

  private struct Proposal {
    let id: String
    let automation: String
    let title: String
    let summary: String
    let rationale: String
    var confidence = 0.82
    var status = "pending"
    var project = "Argus"
    var source: (label: String, url: String)?
    var sessionId: String?
    var cta = "start_session"
    var clearedReason: String?
    var revision: String?
  }

  private static let proposalRecords: [Proposal] = [
    Proposal(
      id: "p-crash", automation: triageId, title: "Fix the crash when a worktree is deleted mid-merge",
      summary:
        "**#1482** reports a crash in `MergeService` when the worktree disappears while a merge is "
        + "running. The stack trace points at an unguarded `fs.stat`.\n\n- Guard the stat\n- Add a regression test",
      rationale: "Reported by three people this week, with a clear stack trace and a one-line fix.",
      confidence: 0.91, source: ("GitHub #1482", "https://github.com/acme/argus/issues/1482")),
    Proposal(
      id: "p-docs", automation: "linear", title: "Ask for repro steps on RN-2210",
      summary: "The issue says the player stutters on Android TV but gives no device or build.",
      rationale: "Can't be triaged without a device and a build number.", confidence: 0.55,
      project: "react-native-client", source: ("RN-2210", "https://linear.app/acme/issue/RN-2210"),
      cta: "open_url", revision: "Mention the Fire TV Stick builds too."),
    Proposal(
      id: "p-branch", automation: "branches", title: "Delete 14 merged branches in luma",
      summary: "Every one of these is already on `main` and has no open pull request.",
      rationale: "Safe: nothing unmerged would be lost.", confidence: 0.97, project: "luma",
      cta: "delete_branch"),
    Proposal(
      id: "p-paths", automation: "branches", title: "Delete stale build output in ~/Work checkouts (~35.7 GB)",
      summary:
        "Nobody has built these in over a month:\n\n- `~/Work/luma/ios/build` (18.2 GB)\n"
        + "- `~/Library/Developer/Xcode/DerivedData/Luma-bxqfz` (12.9 GB)\n- `~/Work/grove/node_modules/.cache` (4.6 GB)\n\n"
        + "**How it comes back:** the next build regenerates all of it.",
      rationale: "Untouched for 34 days and not referenced by any open session.", confidence: 0.9,
      cta: "delete_paths"),
    Proposal(
      id: copyCommandProposalId, automation: "branches",
      title: "Delete the engage-run-5-iphone simulator (6.4 GB): its session is gone",
      summary:
        "The simulator was made for a session deleted 12 days ago and hasn't booted since. "
        + "Argus doesn't delete simulators itself, so run this in a terminal.",
      rationale: "Its session no longer exists and nothing else references the device.", confidence: 0.88,
      cta: "copy_command"),
    Proposal(
      id: "p-started", automation: triageId, title: "Upgrade the terminal renderer to WebGL",
      summary: "Scrolling a long build log drops frames.", rationale: "Measurable win, low risk.",
      status: "auto_started", sessionId: "s-webgl"),
    Proposal(
      id: "p-cleared", automation: triageId, title: "Investigate the slow cold start on iPad",
      summary: "Cold start went from 1.2s to 2.8s.", rationale: "Regression in the last release.",
      status: "superseded", clearedReason: "A later run found the same regression with a profile attached."),
  ]

  /// A pending proposal whose action is a command to copy.
  public static let copyCommandProposalId = "p-simulator"

  private static func ctaJSON(_ p: Proposal) -> [String: Any] {
    switch p.cta {
    case "copy_command":
      [
        "kind": "copy_command", "label": "Copy Command", "force": false,
        "command": "xcrun simctl delete 0D0D815E-89B6-44B4-BAC5-BCB1747FDD2E",
      ]
    case "open_url": ["kind": "open_url", "label": "Open in Linear", "url": p.source?.url ?? "", "force": false]
    case "delete_branch":
      ["kind": "delete_branch", "label": "Delete branches", "branch": "feature/old", "force": false]
    case "delete_paths":
      [
        "kind": "delete_paths", "label": "Delete 35.7 GB", "force": false,
        "paths": deletePathsPreview.entries.map(\.path),
      ]
    default: ["kind": "start_session", "label": "Start a session", "force": false]
    }
  }

  private static func gatewayProposal(_ p: Proposal) -> [String: Any] {
    var json: [String: Any] = [
      "id": p.id, "automation_id": p.automation, "automation_name": name(of: p.automation),
      "run_id": "r-triage-2", "title": p.title, "summary": p.summary, "rationale": p.rationale,
      "confidence": p.confidence, "status": p.status, "project": p.project, "created_at": ago(120),
      "cta": ctaJSON(p),
    ]
    if let source = p.source {
      json["source_label"] = source.label
      json["source_url"] = source.url
    }
    if let sessionId = p.sessionId {
      json["session_id"] = sessionId
      json["agent_id"] = "a-webgl"
    }
    if let reason = p.clearedReason {
      json["cleared_reason"] = reason
      json["cleared_at"] = ago(60)
    }
    if let revision = p.revision { json["revision_request"] = revision }
    return json
  }

  /// `proposals.get` per id and the inbox's list, for cards that look proposals up one by one.
  static func proposalLookups(_ ids: [String]) -> [String: String] {
    let records = proposalRecords.filter { ids.contains($0.id) }
    var fixtures = [ArgusProtocol.Commands.ProposalsList.name: GalleryJSON.encode(records.map(catalogProposal))]
    for record in records {
      fixtures["\(RemoteMethod.proposalsGet.rawValue)?proposal_id=\(record.id)"] =
        GalleryJSON.encode(["proposal": gatewayProposal(record)])
    }
    return fixtures
  }

  private static func catalogProposal(_ p: Proposal) -> [String: Any] {
    var json: [String: Any] = [
      "id": p.id, "automation_id": p.automation, "run_id": "r-triage-2", "title": p.title,
      "summary": p.summary, "rationale": p.rationale, "confidence": p.confidence, "status": p.status,
      "recommended_action": p.cta == "open_url" ? "needs_info" : "start_session",
      "repo_root": root(p.project), "created_at": ago(120), "cta": ctaJSON(p),
    ]
    if let source = p.source {
      json["source_ref"] = ["source_id": "github", "external_id": source.label, "url": source.url]
    }
    if let sessionId = p.sessionId {
      json["session_id"] = sessionId
      json["agent_id"] = "a-webgl"
    }
    if let reason = p.clearedReason {
      json["cleared_reason"] = reason
      json["cleared_at"] = ago(60)
    }
    if let revision = p.revision { json["revision_request"] = revision }
    return json
  }

  private static var guardrailsJSON: [String: Any] {
    [
      "confidence_threshold": 0.8, "max_concurrent_sessions": 2, "max_files_changed": 25,
      "max_cost_usd_per_run": 3, "max_run_minutes": 20, "path_denylist": ["ios/Pods/**", ".env*"],
      "require_clean_ci": true, "retry_other_accounts": true, "push_to_existing_branches": false,
    ]
  }

  public static let triagePlaybook = """
    # Triage new GitHub issues

    For every issue opened since the last run:

    1. Read it and any linked pull requests.
    2. Close obvious duplicates with a link to the original.
    3. For the rest, write a proposal with a confidence and a one-line rationale.

    Never comment on an issue a maintainer has already answered.
    """

  private static var triageDetail: [String: Any] {
    [
      "id": triageId, "name": "Triage new GitHub issues",
      "description": "Reads every issue opened since the last run and proposes the ones worth picking up.",
      "enabled": true, "trigger_kind": "schedule", "cron": "0 9 * * 1-5", "timezone": "Europe/Amsterdam",
      "catch_up": true, "repo_roots": [root("Argus"), root("conductor")], "source_ids": ["github"],
      "playbook": triagePlaybook, "extra_instructions": "", "autonomy": "propose", "model": "default",
      "runner": "claude-code", "guardrails": guardrailsJSON,
      "precheck_command": "test -n \"$(gh issue list --search 'created:>=yesterday' -q '.[]' --json number)\"",
      "precheck_timeout_seconds": 30, "continue_conversation": true,
    ]
  }

  private static var redCiDetail: [String: Any] {
    [
      "id": redCiId, "name": "Fix my red CI",
      "description": "Reads the failing job's log when one of my pull requests goes red and pushes a fix.",
      "enabled": true, "trigger_kind": "signal", "catch_up": true,
      "signal": ["on": ["ci_failed"], "labels": [], "fire": "each", "max_runs_per_hour": 4],
      "repo_roots": [root("Argus"), root("conductor")], "source_ids": ["github"],
      "playbook": "# Fix my red CI\n\nRead the failing job's log, find the cause and push a fix to the same branch.\n",
      "extra_instructions": "", "autonomy": "pr", "runner": "claude-code", "guardrails": guardrailsJSON,
      "precheck_command": "", "precheck_timeout_seconds": 60, "continue_conversation": false,
    ]
  }

  private static var deployHookDetail: [String: Any] {
    [
      "id": deployHookId, "name": "Smoke-test every deploy",
      "description": "Called by the deploy pipeline; clicks through the staging site and reports what broke.",
      "enabled": true, "trigger_kind": "webhook", "catch_up": true,
      "webhook": [
        "fire": "batch", "max_runs_per_hour": 6, "has_secret": true,
        "url": "https://studio-mac.tunnel.example.dev/hooks/automations/deploy-hook",
      ],
      "repo_roots": [root("web-tv-client")], "source_ids": [],
      "playbook": "# Smoke-test every deploy\n\nOpen staging, sign in and walk the five main screens.\n",
      "extra_instructions": "", "autonomy": "propose", "runner": "claude-code", "guardrails": guardrailsJSON,
      "precheck_command": "", "precheck_timeout_seconds": 60, "continue_conversation": false,
    ]
  }

  private static var neverRunDetail: [String: Any] {
    [
      "id": neverRunId, "name": "Review requested pull requests",
      "description": "Reads a pull request when your review is requested and proposes comments worth leaving.",
      "enabled": true, "trigger_kind": "signal", "catch_up": true,
      "signal": ["on": ["review_requested"], "labels": [], "fire": "each", "max_runs_per_hour": 4],
      "repo_roots": [root("Argus")], "source_ids": ["github"],
      "playbook": "# Review requested pull requests\n\nRead the diff and propose the comments worth leaving.\n",
      "extra_instructions": "", "autonomy": "propose", "runner": "claude-code", "guardrails": guardrailsJSON,
      "precheck_command": "", "precheck_timeout_seconds": 60, "continue_conversation": false,
    ]
  }

  private static func detail(_ id: String) -> [String: Any] {
    switch id {
    case neverRunId: neverRunDetail
    case redCiId: redCiDetail
    case deployHookId: deployHookDetail
    default: triageDetail
    }
  }

  private static var calibration: [String: Any] {
    [
      "automation_id": triageId, "sample": 20, "accepted": 9, "auto_started": 2, "dismissed": 6,
      "pending": 2, "resolved": 1, "superseded": 0, "withdrawn": 0, "merged": 8, "abandoned": 2,
      "reverted": 0, "acceptance_rate": 0.6,
      "dismissals": [
        ["title": "Rename the settings window", "reason": "Not a bug — the name is intentional."],
        ["title": "Bump eslint to v10", "reason": "Blocked on a plugin that hasn't caught up."],
      ],
      "accepted_notes": [],
    ]
  }

  private static var memories: [[String: Any]] {
    [
      [
        "name": "maintainers.md", "description": "Who answers which label, so it never pings the wrong person",
        "type": "reference", "body": "- `area:terminal` → @dana\n- `area:git` → @sam", "updated_at": ago(600),
      ],
      [
        "name": "dont-propose-renames.md", "description": "Renames were dismissed four times; skip them",
        "type": "feedback", "body": "Skip proposals that only rename things.", "updated_at": ago(3000),
      ],
    ]
  }

  public static var reportBlocks: [[String: Any]] {
    [
      ["type": "heading", "text": "Dependency digest"],
      [
        "type": "stats",
        "items": [
          ["label": "Outdated", "value": "14", "delta": 3], ["label": "Major", "value": "2"],
          ["label": "Security", "value": "1", "delta": -1],
        ],
      ],
      [
        "type": "markdown",
        "text": "`react-native` 0.81 → 0.83 is the one to plan for: it turns the new architecture on by default.",
      ],
      [
        "type": "table", "columns": ["Package", "Current", "Latest"],
        "rows": [["react-native", "0.81.4", "0.83.1"], ["expo-av", "15.0.2", "16.1.0"], ["zod", "3.24.1", "4.1.5"]],
      ],
      [
        "type": "list",
        "items": [
          ["text": "expo-av is deprecated; move to expo-video", "tone": "warning"],
          ["text": "zod 4 is a drop-in for our usage", "tone": "positive"],
        ],
      ],
      ["type": "proposals", "ids": ["p-crash", "p-cleared"]],
    ]
  }

  /// A pull request review whose report is a markdown table: short, path and prose columns.
  public static let reviewRunId = "r-review-1"

  private static var reviewRunDetail: [String: Any] {
    let run = Run(
      id: reviewRunId, automation: "reviews", status: "succeeded", ago: 20, minutes: 7, cost: 0.64, reason: "manual")
    return ["run": gatewayRun(run), "report_blocks": NSNull(), "report_markdown": reviewReport, "feedback": []]
  }

  private static let reviewReport = """
    ## Review of #1514: reuse worktree slots after a failed merge

    Four comments worth posting; the rest of the diff reads well.

    | # | File:line | Kind | Comment to post |
    |---|---|---|---|
    | 1 | `packages/host/src/services/session/worktreePool.ts:142` | Bug | `release()` returns the slot to the pool before `git worktree prune` finishes, so a session created in that window can pick up a folder git still considers checked out. Await the prune first, or mark the slot as draining until it resolves. |
    | 2 | `packages/host/src/services/session/merge.ts:88` | Bug | The catch swallows the error from `abortMerge` and the caller reports success. Rethrow after logging so the merge sheet shows what failed. |
    | 3 | `packages/host/src/services/session/worktreePool.test.ts:57` | Test | Covers the happy path only. Add a case where the merge fails halfway and assert the slot is reused on the next session. |
    | 4 | `docs/sessions.md:23` | Nit | "re-usable" → "reusable", as everywhere else in the docs. |
    """

  private static func runDetail(_ runId: String) -> [String: Any] {
    if runId == reviewRunId { return reviewRunDetail }
    guard let record = runRecords.first(where: { $0.id == runId }), record.status != "succeeded" else {
      return depsRunDetail
    }
    return ["run": gatewayRun(record), "report_blocks": NSNull(), "feedback": []]
  }

  private static var depsRunDetail: [String: Any] {
    let run = gatewayRun(runRecords[1])
    return [
      "run": run, "report_blocks": reportBlocks,
      "feedback": [
        [
          "id": "f1", "note": "Don't list dev-only packages next time.", "allow_clearing": false,
          "created_at": ago(40),
        ]
      ],
    ]
  }

  private static var sources: [[String: Any]] {
    [
      ["id": "github", "label": "GitHub issues and PRs", "mode": "native", "available": true],
      ["id": "linear", "label": "Linear", "mode": "agent", "available": true],
      ["id": "sentry", "label": "Sentry", "mode": "agent", "available": false],
    ]
  }

  private static var sessions: String {
    GalleryJSON.encode([
      "sessions": [
        [
          "id": "s-webgl", "repo_root": root("Argus"), "kind": "worktree", "branch": "terminal-webgl",
          "display_name": "Upgrade the terminal renderer to WebGL", "status": "ready",
        ]
      ]
    ])
  }

  public static var claudeAccounts: String {
    GalleryJSON.encode([
      "active_id": "work",
      "accounts": [
        [
          "id": "work", "label": "Work", "email": "dev@acme.example", "org_name": "Acme",
          "subscription_type": "max", "needs_reauth": false, "rate_limited": false, "account_type": "claudeai",
        ],
        [
          "id": "personal", "label": "Personal", "email": "dev@example.com", "subscription_type": "pro",
          "needs_reauth": false, "rate_limited": true, "account_type": "claudeai",
        ],
      ],
    ])
  }

  /// Everything the automation, run, quick-run and inbox screens read.
  /// `empty` answers every list with nothing.
  /// `detailId` picks which automation `automations.get` answers with, `runId` which run `automations.run` does.
  /// `follows` gives that automation a Following list.
  public static func automations(
    empty: Bool = false, detailId: String = triageId, runId: String = "r-deps-1",
    follows: [[String: Any]]? = nil
  ) -> [String: String] {
    var opened = detail(detailId)
    if let follows {
      opened["follows"] = follows
      if var signal = opened["signal"] as? [String: Any] {
        signal["on"] = ["ci_failed", "thread_reply", "channel_message", "feature_mentioned", "pr_comment", "issue_comment"]
        signal["fire"] = "daily"
        signal["daily_at"] = "09:00"
        opened["signal"] = signal
        opened["timezone"] = "Europe/Amsterdam"
      }
    }
    let runs = empty ? [] : runRecords
    let proposals = empty ? [] : proposalRecords
    let automations = empty ? [] : automationRecords
    return composer.merging([
      RemoteMethod.projectsList.rawValue: GalleryJSON.projects(GalleryJSON.someProjects),
      RemoteMethod.sessionsList.rawValue: sessions,
      RemoteMethod.automationsList.rawValue: GalleryJSON.encode(["automations": automations.map(automationJSON)]),
      RemoteMethod.automationsRuns.rawValue: GalleryJSON.encode(["runs": runs.map(gatewayRun)]),
      RemoteMethod.automationsScratchRuns.rawValue: GalleryJSON.encode([
        "runs": runs.filter(\.quick).map(gatewayRun)
      ]),
      RemoteMethod.automationsRun.rawValue: GalleryJSON.encode(runDetail(runId)),
      RemoteMethod.automationsGet.rawValue: GalleryJSON.encode(["automation": opened]),
      RemoteMethod.automationsSources.rawValue: GalleryJSON.encode(["sources": sources]),
      RemoteMethod.automationsMemories.rawValue: GalleryJSON.encode(["memories": empty ? [] : memories]),
      RemoteMethod.automationsCalibration.rawValue: GalleryJSON.encode(calibration),
      RemoteMethod.automationsMarkRunRead.rawValue: GalleryJSON.encode([:]),
      RemoteMethod.proposalsList.rawValue: GalleryJSON.encode(["proposals": proposals.map(gatewayProposal)]),
      RemoteMethod.proposalsGet.rawValue: GalleryJSON.encode(["proposal": gatewayProposal(proposalRecords[0])]),
      "\(RemoteMethod.proposalsGet.rawValue)?proposal_id=\(copyCommandProposalId)": GalleryJSON.encode([
        "proposal": gatewayProposal(proposalRecords.first { $0.id == copyCommandProposalId }!)
      ]),
      ArgusProtocol.Commands.ProposalsList.name: GalleryJSON.encode(proposals.map(catalogProposal)),
      ArgusProtocol.Commands.AutomationRunsList.name: GalleryJSON.encode(runs.map(catalogRun)),
      ArgusProtocol.Commands.AutomationCalibration.name: GalleryJSON.encode(calibration),
      ArgusProtocol.Commands.GetSession.name: "null",
      RemoteMethod.claudeAccountsList.rawValue: claudeAccounts,
      ArgusProtocol.Methods.AutomationsUpcoming.name: GalleryJSON.encode(["runs": upcomingRecords(empty: empty)]),
    ]) { _, new in new }
  }
}

extension GalleryFixtures {
  private static let gb = 1_000_000_000.0

  /// The confirm sheet for `p-paths`: fresh sizes, and one path already gone.
  public static let deletePathsPreview = ArgusProtocol.DeletePathsPreview(
    entries: [
      .init(path: "~/Work/luma/ios/build", bytes: 18.2 * gb),
      .init(path: "~/Library/Developer/Xcode/DerivedData/Luma-bxqfzkqpgwhjcmdoyrsdwlnvtoxy", bytes: 12.9 * gb),
      .init(path: "~/Work/grove/node_modules/.cache", bytes: 4.6 * gb),
      .init(path: "~/.android/avd/old_phone.avd", bytes: nil),
    ],
    totalBytes: 35.7 * gb, refusals: [])

  /// The same sheet when the host won't do it: one path changed since the run.
  public static let deletePathsRefused = ArgusProtocol.DeletePathsPreview(
    entries: Array(deletePathsPreview.entries.prefix(2)), totalBytes: 31.1 * gb,
    refusals: [
      .init(path: "~/Work/grove/node_modules/.cache", reason: "was modified 3h ago, so it may still be in use"),
      .init(path: "~/Documents/exports", reason: "is under ~/Documents"),
    ])

  /// What the notifications screens list: a repeated error and a warning.
  @MainActor public static func notifications(into log: NotificationsLog) {
    log.clear()
    log.push(.warning, "Linear isn't connected, so the backlog automation skipped its run.", source: "automations")
    log.push(.error, "Couldn't read the inbox: the host stopped answering.", source: "proposals")
    log.push(.error, "Couldn't read the inbox: the host stopped answering.", source: "proposals")
    log.push(
      .error,
      "git worktree add failed: fatal: '/Users/dev/.argus/worktrees/Argus-argus-worktrees/fix-crash' already exists",
      source: "sessions")
  }
}

extension GalleryFixtures {
  /// The projects the triage automation reads, as its detail lists them.
  public static var triageRoots: [String] { [root("Argus"), root("conductor")] }
}

extension GalleryFixtures {
  private static func inDays(_ days: Double) -> Double { (Date().timeIntervalSince1970 + days * 86_400) * 1000 }

  /// A Following list: a pull request with feature terms and the Linear issue and
  /// project it brought along, a Slack thread ending tomorrow, a channel Argus
  /// isn't in, and one that ended.
  public static var signalFollows: [[String: Any]] {
    let pr = "f-pr"
    func follow(
      _ id: String, _ kind: String, _ title: String, reason: String, url: String, added: Double, ends: Double?,
      ended: Double? = nil, parent: String? = nil, terms: [String] = [], unreachable: String? = nil,
      ref: [String: Any] = [:]
    ) -> [String: Any] {
      [
        "id": id, "kind": kind, "url": url, "title": title, "reason": reason, "feature_terms": terms,
        "parent_id": parent ?? NSNull(), "via": parent == nil ? NSNull() : "#1234", "added_at": inDays(added),
        "ends_at": ends.map(inDays) ?? NSNull(), "ended_at": ended.map(inDays) ?? NSNull(),
        "unreachable": unreachable ?? NSNull(), "ref": ref,
      ]
    }
    return [
      follow(
        pr, "pull_request", "Redesign the checkout flow", reason: "feedback on the new checkout flow",
        url: "https://github.com/acme/shop/pull/1234", added: -1, ends: 13,
        terms: ["one-tap checkout", "express pay", "saved cards"], ref: ["repo": "acme/shop", "number": 1234]),
      follow(
        "f-issue", "linear_issue", "SHOP-88 One-tap checkout for returning customers", reason: "",
        url: "https://linear.app/acme/issue/SHOP-88", added: -1, ends: 13, parent: pr,
        ref: ["identifier": "SHOP-88"]),
      follow(
        "f-project", "linear_project", "Checkout 2.0", reason: "", url: "https://linear.app/acme/project/checkout-2",
        added: -1, ends: 13, parent: pr, ref: ["project_id": "p-checkout"]),
      follow(
        "f-android", "slack_thread", "Anyone tried the new checkout on Android yet?", reason: "beta testers' reports",
        url: "https://acme.slack.com/archives/C0BETA/p1765800000000100", added: -13, ends: 1,
        ref: ["channel": "C0BETA", "thread_ts": "1765800000.000100"]),
      follow(
        "f-channel", "slack_channel", "#checkout-feedback", reason: "customer feedback on checkout",
        url: "https://acme.slack.com/archives/C0CHECKOUT", added: -3, ends: nil,
        unreachable: "Argus isn't in #checkout-feedback. Invite @Argus to it.",
        ref: ["channel": "C0CHECKOUT", "channel_name": "checkout-feedback"]),
      follow(
        "f-ended", "linear_issue", "SHOP-71 Apple Pay button misaligned", reason: "Added by you",
        url: "https://linear.app/acme/issue/SHOP-71", added: -20, ends: -6, ended: -6,
        ref: ["identifier": "SHOP-71"]),
    ]
  }
}
