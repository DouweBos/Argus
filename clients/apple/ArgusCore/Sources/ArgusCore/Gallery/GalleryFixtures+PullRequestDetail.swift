import ArgusKit
import Foundation

/// One pull request in full, in four states, as the host bakes it: a draft with conflicts and
/// pending checks, an approved green one, a merged one, and one with no description. Serialised for both the Mac's
/// `get_pull_request_detail` (camelCase) and the phone's `github.pull_request` (snake_case).
extension GalleryFixtures {
  public enum PullRequestScenario: String, CaseIterable, Sendable {
    case draftConflicts, approved, merged, noDescription, bypass

    public var number: Int {
      switch self {
      case .draftConflicts: 482
      case .approved: 479
      case .merged: 470
      case .noDescription: 488
      case .bypass: 491
      }
    }
  }

  /// `pullRequests`, with `scenario` as the pull request opened in full.
  public static func pullRequests(_ scenario: PullRequestScenario) -> [String: String] {
    var fixtures = pullRequests
    fixtures[RemoteMethod.githubPullRequest.rawValue] = GalleryJSON.encode(["pull_request": phoneDetail(scenario)])
    fixtures[ArgusProtocol.Commands.GetPullRequestDetail.name] = GalleryJSON.encode(macDetail(scenario))
    return fixtures
  }

  private struct Comment {
    var id: String
    var author: String
    var days: Double
    var blocks: [[String: Any?]]
    var review: String? = nil
    var reactions: [(String, Int, Bool)] = []
    var inline: [(String, Int, String, Bool)] = []

    var body: String { blocks.compactMap { $0["markdown"] as? String }.joined(separator: "\n\n") }
  }

  private struct Detail {
    var number: Int
    var title: String
    var state = "OPEN"
    var draft = false
    var merged = false
    var mergeable = "MERGEABLE"
    var head: String
    var author: String
    var createdDays: Double
    var lastVisitDays: Double?
    var editedBy: String?
    var blocks: [[String: Any?]]
    var reactions: [(String, Int, Bool)]
    var decision: String?
    var reviewers: [(String, String)]
    var assignees: [String]
    var labels: [String]
    var linked: [(String, String, String?)]
    var stackedOn: [(Int, String, String, Bool)]
    var stackedBy: [(Int, String, String, Bool)]
    var checks: [(String, String, String?, Bool)]
    var comments: [Comment]
    var commits: [(String, String, String, Double)]
    var unresolved: Int
    var headExists = true
    /// The merged one was someone else's: no Edit.
    var viewerCanEdit = true
    /// GitHub lets the viewer merge past branch protection.
    var viewerCanBypass = false
    var additions: Int
    var deletions: Int
  }

  private static func markdown(_ text: String) -> [String: Any?] { ["kind": "markdown", "summary": nil, "markdown": text] }
  private static func details(_ summary: String, _ text: String) -> [String: Any?] {
    ["kind": "details", "summary": summary, "markdown": text]
  }
  private static func pill(_ number: Int, _ title: String, _ state: String) -> String {
    "[#\(number) \(title)](argus://pull-requests/acme/luma/\(number)?state=\(state))"
  }
  /// A `#123` that is an issue on the code host, as the host links it: opens in the browser.
  private static func issuePill(_ number: Int, _ title: String, _ state: String) -> String {
    let url = "https%3A%2F%2Fgithub.com%2Facme%2Fluma%2Fissues%2F\(number)"
    return "[#\(number) \(title)](argus://external/issue?url=\(url)&state=\(state))"
  }

  private static func detail(_ scenario: PullRequestScenario) -> Detail {
    switch scenario {
    case .draftConflicts:
      Detail(
        number: 482, title: "Pick a merge strategy per project", draft: true, mergeable: "CONFLICTING",
        head: GalleryGit.branch, author: "maya-chen", createdDays: 6, lastVisitDays: 1.2, editedBy: "maya-chen",
        blocks: [
          markdown(
            "Stacked on \(pill(478, "Move the merge flow into the session service", "open")). Fixes [LUM-212 Merge strategy per project](argus://issues/LUM-212) and \(issuePill(463, "Merge sheet ignores the project's hooks", "open")). Ports [!57 Merge strategy setting](argus://pull-requests/acme/platform/luma-server/57?state=merged) from the server's GitLab."),
          markdown(
            "Sessions merge with the project's chosen strategy instead of always making a merge commit.\n\n- **Squash** by default, so a session lands as one commit\n- Rebase and merge commits stay available in Project Settings\n- Hooks still run before the merge, so a failing check stops it\n\n- [x] Strategy picker in Project Settings\n- [ ] Migrate projects that set `mergeCommit` by hand"),
          details(
            "Test plan",
            "1. Set the strategy to **Rebase** in Project Settings\n2. Merge a session with three commits\n3. `git log --oneline main` shows all three, no merge commit"),
        ],
        reactions: [("THUMBS_UP", 2, true), ("ROCKET", 1, false)],
        decision: "REVIEW_REQUIRED",
        reviewers: [("jonas-weber", "COMMENTED"), ("priya-raman", "REQUESTED")],
        assignees: ["maya-chen"], labels: ["enhancement", "sessions"],
        linked: [("linear", "LUM-212", "Merge strategy per project")],
        stackedOn: [(478, "Move the merge flow into the session service", "OPEN", false)],
        stackedBy: [(486, "Remember the strategy per session", "OPEN", true)],
        checks: [
          ("build (macos-15)", "completed", "success", true), ("lint", "completed", "success", false),
          ("test (node 24)", "in_progress", nil, true), ("e2e (chromium)", "queued", nil, true),
          ("typecheck", "in_progress", nil, true),
        ],
        comments: [
          Comment(
            id: "c1", author: "linear", days: 5.9,
            blocks: [markdown("[LUM-212 Merge strategy per project](argus://issues/LUM-212)")]),
          Comment(
            id: "c2", author: "jonas-weber", days: 3,
            blocks: [
              markdown(
                "Squash as the default is right, and it settles \(issuePill(455, "Squash drops co-authors", "closed")). One thing: the merge sheet still says *Merge commit* when the project picked squash.")
            ],
            review: "COMMENTED", reactions: [("EYES", 1, false)],
            inline: [("src/session/merge.ts", 42, "This falls back to a merge commit when the setting is missing; should it be squash?", false)]),
          Comment(id: "c3", author: "maya-chen", days: 2, blocks: [markdown("/snapshot")]),
          Comment(
            id: "c4", author: "argus-bot", days: 1.99,
            blocks: [markdown("Snapshot published: `0.74.0-snapshot.482.1`")]),
          Comment(
            id: "c5", author: "maya-chen", days: 0.6,
            blocks: [markdown("Fixed the sheet's label in \(pill(484, "Show the project's strategy in the merge sheet", "merged")). /snapshot")]),
          Comment(
            id: "c6", author: "argus-bot", days: 0.59,
            blocks: [markdown("Snapshot published: `0.74.0-snapshot.482.2`")], reactions: [("HOORAY", 1, true)]),
        ],
        commits: [
          ("a1c9e04", "Add a merge strategy to project settings", "maya-chen", 5.8),
          ("b72f310", "Squash by default", "maya-chen", 5.7),
          ("c03d8a1", "Read the strategy in the merge sheet", "maya-chen", 0.8),
          ("d5e1b77", "Migrate hand-set mergeCommit projects", "maya-chen", 0.3),
        ],
        unresolved: 1, additions: 412, deletions: 96)
    case .approved:
      Detail(
        number: 479, title: "Debounce terminal resize events while the window drags", head: "fix/terminal-resize-flicker",
        author: "jonas-weber", createdDays: 2, lastVisitDays: 0.2, editedBy: nil,
        blocks: [
          markdown(
            "Dragging the window resized every terminal on each frame, so long outputs flickered and reflowed.\n\nResizes now wait 80 ms after the last one. Closes \(issuePill(471, "Terminal flickers while resizing", "open")).")
        ],
        reactions: [("HEART", 1, false)], decision: "APPROVED",
        reviewers: [("maya-chen", "APPROVED"), ("sam-okafor", "APPROVED")],
        assignees: ["jonas-weber"], labels: ["bug", "terminal"],
        linked: [("github", "#471", "Terminal flickers while resizing")], stackedOn: [], stackedBy: [],
        checks: [
          ("build (macos-15)", "completed", "success", true), ("lint", "completed", "success", true),
          ("test (node 24)", "completed", "success", true), ("e2e (chromium)", "completed", "success", false),
        ],
        comments: [
          Comment(
            id: "a1", author: "maya-chen", days: 1, blocks: [markdown("Tried it on a 4K display: no flicker at all.")],
            review: "APPROVED", reactions: [("THUMBS_UP", 1, false)]),
          Comment(id: "a2", author: "sam-okafor", days: 0.4, blocks: [], review: "APPROVED"),
        ],
        commits: [
          ("e91a2c3", "Debounce resize while dragging", "jonas-weber", 1.9),
          ("f40b9d2", "Flush the last size on mouse up", "jonas-weber", 0.5),
        ],
        unresolved: 0, additions: 38, deletions: 12)
    case .merged:
      Detail(
        number: 470, title: "Move the diff parser into its own module", state: "MERGED", merged: true,
        head: "argus/move-the-diff-parser", author: "argus-agent", createdDays: 9, lastVisitDays: nil, editedBy: nil,
        blocks: [markdown("The diff parser moves to `@argus/diff` with its tests, so the web client can use it too.")],
        reactions: [], decision: "APPROVED", reviewers: [("maya-chen", "APPROVED")], assignees: [], labels: [],
        linked: [], stackedOn: [], stackedBy: [],
        checks: [("build (macos-15)", "completed", "success", true), ("test (node 24)", "completed", "success", true)],
        comments: [
          Comment(id: "m1", author: "maya-chen", days: 8, blocks: [markdown("Nice and contained.")], review: "APPROVED")
        ],
        commits: [("0aa13f9", "Move the diff parser into packages/diff", "argus-agent", 8.5)],
        unresolved: 0, viewerCanEdit: false, additions: 640, deletions: 602)
    case .noDescription:
      Detail(
        number: 488, title: "Bump the bundled Node to 24.4", head: "chore/node-24-4", author: "maya-chen",
        createdDays: 0.3, lastVisitDays: nil, editedBy: nil, blocks: [], reactions: [], decision: "REVIEW_REQUIRED",
        reviewers: [("jonas-weber", "REQUESTED")], assignees: ["maya-chen"], labels: ["dependencies"],
        linked: [], stackedOn: [], stackedBy: [],
        checks: [("build (macos-15)", "completed", "success", true), ("test (node 24)", "in_progress", nil, true)],
        comments: [],
        commits: [("7c2e0d4", "Bump the bundled Node to 24.4", "maya-chen", 0.3)],
        unresolved: 0, additions: 3, deletions: 3)
    case .bypass:
      Detail(
        number: 491, title: "Hotfix the release feed URL", head: "fix/release-feed-url", author: "maya-chen",
        createdDays: 0.1, lastVisitDays: nil, editedBy: nil,
        blocks: [markdown("The update feed moved; installed apps can't find new releases until this ships.")],
        reactions: [], decision: "REVIEW_REQUIRED", reviewers: [("jonas-weber", "REQUESTED")],
        assignees: ["maya-chen"], labels: ["bug", "release"], linked: [], stackedOn: [], stackedBy: [],
        checks: [
          ("build (macos-15)", "completed", "success", true), ("lint", "completed", "success", true),
          ("e2e (chromium)", "completed", "failure", true), ("test (node 24)", "in_progress", nil, true),
        ],
        comments: [],
        commits: [("b81f3e2", "Point the release feed at the new host", "maya-chen", 0.1)],
        unresolved: 0, viewerCanBypass: true, additions: 2, deletions: 2)
    }
  }

  private static func avatar(_ login: String) -> String? { nil }

  private static func reactions(_ list: [(String, Int, Bool)], snake: Bool) -> [[String: Any]] {
    list.map { ["content": $0.0, "count": $0.1, snake ? "viewer_has_reacted" : "viewerHasReacted": $0.2] }
  }

  private static func link(_ l: (Int, String, String, Bool), snake: Bool) -> [String: Any] {
    [
      "number": l.0, "title": l.1, "state": l.2, snake ? "is_draft" : "isDraft": l.3,
      "url": "https://github.com/acme/luma/pull/\(l.0)", "repo": "acme/luma",
    ]
  }

  private static func linkedIssue(_ i: (String, String, String?), snake: Bool) -> [String: Any?] {
    let linear = i.0 == "linear"
    return [
      "source": i.0, "identifier": i.1, "title": i.2,
      "url": linear ? "https://linear.app/acme/issue/\(i.1)" : "https://github.com/acme/luma/issues/\(i.1.dropFirst())",
      snake ? "argus_url" : "argusUrl": linear ? "argus://issues/\(i.1)" : nil,
    ]
  }

  private static func people(_ logins: [String], snake: Bool) -> [[String: Any?]] {
    logins.map { ["login": $0, snake ? "avatar_url" : "avatarUrl": avatar($0)] }
  }

  private static func participants(_ d: Detail) -> [String] {
    var seen: [String] = []
    for login in [d.author] + d.comments.map(\.author) where !seen.contains(login) { seen.append(login) }
    return seen
  }

  private static func body(_ d: Detail) -> String {
    d.blocks.compactMap { $0["markdown"] as? String }.joined(separator: "\n\n")
  }

  static func macDetail(_ scenario: PullRequestScenario) -> [String: Any?] {
    let d = detail(scenario)
    let url = "https://github.com/acme/luma/pull/\(d.number)"
    return [
      "nodeId": "PR_\(d.number)", "number": d.number, "title": d.title, "repoNameWithOwner": "acme/luma",
      "repoUrl": "https://github.com/acme/luma", "url": url, "author": d.author, "authorAvatarUrl": nil,
      "body": body(d), "bodyHtml": "", "bodyBlocks": d.blocks, "reactions": reactions(d.reactions, snake: false),
      "state": d.state, "isDraft": d.draft, "merged": d.merged, "mergeable": d.mergeable, "headRefName": d.head,
      "baseRefName": "main", "additions": d.additions, "deletions": d.deletions, "changedFiles": 4,
      "commits": d.commits.count, "labels": d.labels, "createdAt": iso(daysAgo: d.createdDays),
      "updatedAt": iso(daysAgo: 0.05), "lastEditedBy": d.editedBy,
      "lastEditedAt": d.editedBy == nil ? nil : iso(daysAgo: 0.7), "viewerLogin": "maya-chen",
      "viewerCanEdit": d.viewerCanEdit, "viewerCanBypass": d.viewerCanBypass, "reviewDecision": d.decision,
      "reviewers": d.reviewers.map { ["login": $0.0, "avatarUrl": nil, "state": $0.1] as [String: Any?] },
      "assignees": people(d.assignees, snake: false), "participants": people(participants(d), snake: false),
      "linkedIssues": d.linked.map { linkedIssue($0, snake: false) },
      "stackedOn": d.stackedOn.map { link($0, snake: false) }, "stackedBy": d.stackedBy.map { link($0, snake: false) },
      "unresolvedThreads": d.unresolved, "headRefExists": d.headExists,
      "lastVisitedAt": d.lastVisitDays.map { iso(daysAgo: $0) }, "repoRoot": "/Users/dev/Projects/luma",
      "checks": d.checks.map { name, status, conclusion, required in
        [
          "name": name, "status": status, "conclusion": conclusion, "isRequired": required, "description": nil,
          "detailsUrl": "https://github.com/acme/luma/actions/runs/1",
        ] as [String: Any?]
      },
      "comments": d.comments.map { c in
        [
          "id": c.id, "author": c.author, "authorAvatarUrl": nil, "body": c.body, "bodyHtml": "", "bodyBlocks": c.blocks,
          "createdAt": iso(daysAgo: c.days), "kind": c.review == nil ? "issue" : "review", "reviewState": c.review,
          "url": "\(url)#\(c.id)", "reactions": reactions(c.reactions, snake: false), "isAuthor": c.author == d.author,
          "lastEditedBy": nil, "lastEditedAt": nil,
          "inlineComments": c.inline.enumerated().map { index, inline in
            [
              "id": "\(c.id)-\(index)", "path": inline.0, "line": inline.1, "body": inline.2, "bodyHtml": "",
              "isResolved": inline.3, "createdAt": iso(daysAgo: c.days), "url": "\(url)#\(c.id)-\(index)",
            ] as [String: Any?]
          },
        ] as [String: Any?]
      },
      "commitList": d.commits.map { sha, subject, author, days in
        [
          "oid": "\(sha)0000000000000000000000000000000", "abbreviatedOid": sha, "author": author,
          "authorAvatarUrl": nil, "committedDate": iso(daysAgo: days), "message": subject,
          "statusRollup": sha == d.commits.last?.0 ? "PENDING" : "SUCCESS",
          "url": "https://github.com/acme/luma/commit/\(sha)",
        ] as [String: Any?]
      },
      "files": [
        ["path": "README.md", "changeType": "MODIFIED", "additions": 2, "deletions": 0],
        ["path": "src/legacy/bridge.ts", "changeType": "DELETED", "additions": 0, "deletions": 3],
        ["path": "src/session/merge.ts", "changeType": "MODIFIED", "additions": 9, "deletions": 4],
        ["path": "src/session/strategy.test.ts", "changeType": "ADDED", "additions": 8, "deletions": 0],
      ],
    ]
  }

  static func phoneDetail(_ scenario: PullRequestScenario) -> [String: Any?] {
    let d = detail(scenario)
    let url = "https://github.com/acme/luma/pull/\(d.number)"
    return [
      "node_id": "PR_\(d.number)", "number": d.number, "title": d.title, "repo": "acme/luma", "url": url,
      "author": d.author, "author_avatar_url": nil, "body": body(d), "body_blocks": d.blocks,
      "reactions": reactions(d.reactions, snake: true), "state": d.state, "is_draft": d.draft, "merged": d.merged,
      "mergeable": d.mergeable, "head_ref": d.head, "base_ref": "main", "head_sha": d.commits.last?.0,
      "additions": d.additions, "deletions": d.deletions, "changed_files": 4,
      "created_at": iso(daysAgo: d.createdDays), "last_edited_by": d.editedBy,
      "last_edited_at": d.editedBy == nil ? nil : iso(daysAgo: 0.7), "viewer_login": "maya-chen",
      "viewer_can_edit": d.viewerCanEdit, "viewer_can_bypass": d.viewerCanBypass, "review_decision": d.decision,
      "reviewers": d.reviewers.map { ["login": $0.0, "avatar_url": nil, "state": $0.1] as [String: Any?] },
      "assignees": people(d.assignees, snake: true), "participants": people(participants(d), snake: true),
      "labels": d.labels, "linked_issues": d.linked.map { linkedIssue($0, snake: true) },
      "stacked_on": d.stackedOn.map { link($0, snake: true) }, "stacked_by": d.stackedBy.map { link($0, snake: true) },
      "unresolved_threads": d.unresolved, "head_ref_exists": d.headExists,
      "last_visited_at": d.lastVisitDays.map { iso(daysAgo: $0) }, "repo_root": "/Users/dev/Projects/luma",
      "checks": d.checks.map { name, status, conclusion, required in
        [
          "name": name, "status": status, "conclusion": conclusion, "required": required,
          "details_url": "https://github.com/acme/luma/actions/runs/1",
        ] as [String: Any?]
      },
      "comments": d.comments.map { c in
        [
          "id": c.id, "author": c.author, "author_avatar_url": nil, "body": c.body, "body_blocks": c.blocks,
          "created_at": iso(daysAgo: c.days), "kind": c.review == nil ? "issue" : "review", "review_state": c.review,
          "url": "\(url)#\(c.id)", "reactions": reactions(c.reactions, snake: true), "is_author": c.author == d.author,
          "last_edited_by": nil,
          "inline_comments": c.inline.enumerated().map { index, inline in
            [
              "id": "\(c.id)-\(index)", "path": inline.0, "line": inline.1, "body": inline.2,
              "url": "\(url)#\(c.id)-\(index)", "is_resolved": inline.3,
            ] as [String: Any?]
          },
        ] as [String: Any?]
      },
      "commits": d.commits.map { sha, subject, author, days in
        [
          "oid": "\(sha)0000000000000000000000000000000", "short_oid": sha, "subject": subject, "author": author,
          "author_avatar_url": nil, "date": iso(daysAgo: days), "url": "https://github.com/acme/luma/commit/\(sha)",
        ] as [String: Any?]
      },
    ]
  }
}
