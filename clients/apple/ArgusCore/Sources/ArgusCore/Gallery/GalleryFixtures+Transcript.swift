import ArgusKit
import Foundation

/// One agent's chat in each state the agent screen shows, shared by the Mac and
/// iOS transcript stories. The agent is always `transcriptAgent`.
extension GalleryFixtures {
  public static let transcriptAgent = "gallery-agent"
  public static let transcriptSession = "gallery-session"

  public enum TranscriptState: Sendable {
    /// A finished turn with follow-ups suggested.
    case idle
    /// A teammate's conversation: a duty run handed over, its summary, and a reply.
    case dutyReport
    /// Mid-turn: a running call, tasks and todos, a queued and an unsent message.
    case working
    /// Waiting on a Bash permission.
    case permission
    /// Waiting on an AskUserQuestion answer.
    case question
    /// Waiting on a `request_secret` card.
    case secret
    /// Resumed past a question its previous run never got answered.
    case expiredQuestion
    /// Waiting on plan approval.
    case plan
    /// A sub-agent and a background shell still running.
    case subagents
    /// The process is gone.
    case stopped
    /// Stopped on a spent usage limit, a continue scheduled.
    case limit
    /// Nothing said yet.
    case empty
    /// Continued on Codex from a Claude Code chat that hit its limit.
    case handoff
    /// The runner's own slash commands: a bare `/review`, then `/compact` with text after it.
    case command
    /// A finished turn that published a claude.ai Artifact.
    case artifact
    /// Mid-reply: the answer streaming in after its tool calls; see `seedDraft`.
    case streaming
    /// Thinking streaming under the working verb, before any reply.
    case thinking
    /// Turns nobody sent: a background agent finished, then a scheduled check-in.
    case woke
    /// The Argus assistant: settings changed (one undone) and a screen opened.
    case assistant
    /// An orchestrator's replies linking agents, a PR, an issue, proposals and a session, drawn as cards;
    /// see `GalleryFixtures+References`.
    case references
    /// Replies quoting earlier messages, the chat moved to Codex and its model and effort changed;
    /// a reply waits in the composer. See `GalleryFixtures+Replies`.
    case replied
    /// A teammate's chat over a year: day dividers, and runs of replies close together;
    /// see `GalleryFixtures+TranscriptDays`.
    case days
    /// The same chat once a guest has written in it: the desktop's header lines name their senders.
    case daysGuest
    /// `@ci-fixer` in a message: a teammate pill, the agent asking it, and a front desk's "Sent to" note.
    case teammateMentions
    /// An orchestrator's callback note for two children, one idle and one needing an answer;
    /// see `GalleryFixtures+ChildCallback`.
    case childCallback
  }

  /// Every reply the agent screen asks for, in `state`. The agent runs as `account`;
  /// the computer's default is `personal`.
  public static func transcript(_ state: TranscriptState, runningOn account: String = "personal") -> [String: String] {
    var fixtures = composer
    var status = agentStatus(state)
    status["account_id"] = account
    fixtures[RemoteMethod.agentsStatus.rawValue] = GalleryJSON.encode(["agent": status])
    fixtures[RemoteMethod.agentsTranscript.rawValue] = GalleryJSON.encode(transcriptPage(state))
    fixtures[RemoteMethod.agentsQueueList.rawValue] = GalleryJSON.encode([
      "messages": state == .working
        ? [["id": "q1", "text": "Then run the gallery for both themes and post the paths.", "queued_at": t(30)]]
        : []
    ])
    fixtures[RemoteMethod.agentsMcpStatus.rawValue] = GalleryJSON.encode(mcpStatus)
    fixtures[RemoteMethod.agentsMcpServer.rawValue] = GalleryJSON.encode([
      "auth_url": "https://mcp.example.com/authorize", "callback_expected": true,
    ])
    fixtures[RemoteMethod.sessionsViewing.rawValue] = "{}"
    fixtures[RemoteMethod.agentsAskSide.rawValue] = GalleryJSON.encode([
      "answer": """
        Mostly female today. **Aubrey** started as a boy's name (from Alberich, "elf ruler") and stayed one \
        in Britain into the 20th century, but in the US it has been given far more often to girls since the 1970s.
        """,
    ])
    fixtures[RemoteMethod.sessionsList.rawValue] = GalleryJSON.encode(["sessions": [Any]()])
    fixtures[RemoteMethod.sessionsFiles.rawValue] = GalleryJSON.encode(["files": [
      "clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentTranscriptView.swift",
      "clients/apple/ArgusUI/Sources/ArgusUI/DesignSystem/ReadingColumn.swift",
    ]])
    fixtures[RemoteMethod.claudeAccountsList.rawValue] = GalleryJSON.encode([
      "active_id": "personal",
      "accounts": [
        [
          "id": "personal", "label": "Personal", "email": "dev@example.com", "subscription_type": "Max",
          "needs_reauth": false, "rate_limited": state == .limit, "account_type": "claudeai",
        ],
        [
          "id": "work", "label": "Work", "email": "dev@acme.com", "org_name": "Acme", "subscription_type": "Team",
          "needs_reauth": false, "rate_limited": false, "account_type": "claudeai",
        ],
      ],
    ])
    fixtures[RemoteMethod.agentsLimitHandoff.rawValue] = GalleryJSON.encode([
      "accounts": state == .limit ? [["account_id": "work", "label": "Work", "detail": "Acme · Team"]] : []
    ])
    // The Mac's file links ask which worktree the session is in and which editors there are.
    fixtures["get_session"] = "null"
    fixtures["list_editors"] = GalleryJSON.encode([["id": "vscode", "name": "Visual Studio Code", "available": true]])
    if state == .references { fixtures.merge(referenceLookups) { _, new in new } }
    if state == .childCallback { fixtures.merge(childCallbackLookups) { _, new in new } }
    return fixtures
  }

  /// The agent's MCP servers, one in every state.
  public static var mcpStatus: [String: Any] {
    [
      "servers": [
        ["name": "argus", "status": "connected", "source": "project", "tool_count": 48],
        ["name": "conductor", "status": "connected", "source": "user", "tool_count": 31],
        ["name": "claude.ai Linear", "status": "connected", "source": "claudeai", "tool_count": 22],
        ["name": "claude.ai Slack", "status": "needs-auth", "source": "claudeai"],
        ["name": "plugin:team-tools:linear", "status": "needs-auth", "source": "plugin"],
        ["name": "figma-dev-mode", "status": "pending", "source": "user"],
        [
          "name": "posthog", "status": "failed", "source": "user",
          "error": "spawn npx ENOENT: the command could not be found on PATH",
        ],
        ["name": "playwright", "status": "disabled", "source": "project"],
      ]
    ]
  }

  // MARK: Status

  static func agentStatus(_ state: TranscriptState) -> [String: Any] {
    let status: String =
      switch state {
      case .idle, .empty, .limit, .handoff, .command, .expiredQuestion, .artifact, .dutyReport, .woke, .assistant,
        .replied, .references, .days, .daysGuest, .teammateMentions, .childCallback:
        "idle"
      case .working, .subagents, .streaming, .thinking: "running"
      case .permission, .question, .secret, .plan: "requires_action"
      case .stopped: "stopped"
      }
    var agent: [String: Any] = [
      "agent_id": transcriptAgent, "session_id": transcriptSession, "session_label": "Cap the iPad transcript",
      "project_name": "Argus", "title": "Cap the iPad transcript", "status": status,
      "model": "claude-opus-5-5", "context_window": 200_000, "permission_mode": "default",
      "created_at": t(0), "last_activity_at": t(31), "runner_id": "claude-code",
      "runner_session_id": "6c1f0a52-3c1e-4c0e-9d57-6b0e1d1f2a11",
    ]
    switch state {
    case .permission: agent["awaiting"] = "permission"
    case .question, .secret: agent["awaiting"] = "question"
    case .plan:
      agent["awaiting"] = "plan"
      agent["permission_mode"] = "plan"
    case .limit:
      agent["limit_stalled"] = true
      agent["limit_resume_at"] = Date().timeIntervalSince1970 * 1000 + 2 * 3_600_000
    case .handoff, .replied:
      agent["runner_id"] = "codex"
      agent["model"] = "gpt-5.5-codex"
    default: break
    }
    return agent
  }

  // MARK: Transcript

  private static func transcriptPage(_ state: TranscriptState) -> [String: Any] {
    var page: [String: Any] = ["messages": messages(state), "total": messages(state).count]
    switch state {
    case .idle:
      page["follow_ups"] = [
        "Run the iOS gallery on the iPad too", "Commit this", "Check the stopped footer on a 320pt phone",
      ]
    case .working:
      page["pending_tool_name"] = "Bash"
      page["tasks"] = [
        ["id": "1", "subject": "Cap the transcript", "activeForm": "Capping the transcript", "status": "completed"],
        [
          "id": "2", "subject": "Match the Mac's message rows", "activeForm": "Matching the Mac's message rows",
          "status": "in_progress",
        ],
        ["id": "3", "subject": "Render both galleries", "status": "pending"],
      ]
      page["todos"] = [
        ["content": "Read the Mac transcript rows", "status": "completed"],
        ["content": "Build for the iOS simulator", "activeForm": "Building for the iOS simulator", "status": "in_progress"],
        ["content": "Write the changeset", "status": "pending"],
      ]
    default: break
    }
    return page
  }

  private static func messages(_ state: TranscriptState) -> [[String: Any]] {
    switch state {
    case .empty: return []
    case .idle, .stopped: return conversation + [finalAnswer]
    case .limit: return conversation + [finalAnswer] + limitNotes
    case .working: return conversation + working
    case .streaming: return conversation + streamed
    case .thinking: return conversation + [finalAnswer, askedToStream]
    case .permission: return conversation + [pending(bashPermission)]
    case .question: return conversation + [pending(question)]
    case .secret: return conversation + [pending(secretRequest)]
    case .expiredQuestion:
      return conversation + [
        pending(expired(question)), user("u9", 20, "continue"),
        assistant("m7", 27, text: ["No answer on the width, so I went with the reading column, as on the Mac."]),
      ]
    case .plan: return conversation + [pending(plan)]
    case .subagents: return conversation + subagents
    case .handoff: return handedOff
    case .dutyReport: return dutyReport
    case .woke: return conversation + [finalAnswer] + woke
    case .command: return commandChat
    case .artifact: return conversation + published
    case .assistant: return assistantChat
    case .replied: return replied
    case .references: return referenceChat
    case .days: return daysChat
    case .daysGuest: return daysGuestChat
    case .teammateMentions: return teammateMentionChat
    case .childCallback: return childCallbackChat
    }
  }

  /// See `TranscriptState.teammateMentions` and spec/composites/teammate-mentions.md.
  private static var teammateMentionChat: [[String: Any]] {
    [
      mentioning(
        user("tm0", 1, "@ci-fixer is the iOS timeout on main the flaky one? Check @src/ci/simulator.ts too."),
        ["ci-fixer": ciFixerId]),
      assistant(
        "tm1", 2,
        calls: [
          askTeammate
        ]),
      assistant(
        "tm2", 3,
        text: ["CI Fixer says it's the known one: a stale simulator lock. Clearing it in the job fixes the timeout."]),
      // A teammate deleted since: its handle stays plain text, not a file link.
      mentioning(user("tm2b", 4, "Thanks. @flaky-hunter had a theory about this too."), ["flaky-hunter": "t-deleted"]),
      mentioning(user("tm3", 5, "@reviewer can you look at the PR once it's green?"), ["reviewer": reviewerId]),
      [
        "id": "tm4", "role": "system", "text_blocks": ["Sent to @reviewer"], "tool_calls": [], "timestamp": t(5),
        "note": ["kind": "info", "route": "/teammates/\(reviewerId)/threads/th-main?message=m-handed"],
      ],
    ]
  }

  /// An answered hand-off, its result ending with the conversation it happened in.
  private static var askTeammate: [String: Any] {
    call(
      "tm-ask", "mcp__argus__ask_teammate",
      [
        "handle": "ci-fixer",
        "message": "Is the iOS job timing out on main the known flaky simulator boot, or something new?",
      ],
      output: """
        It's the stale simulator lock again: the boot waits on it. Clearing it in the job fixes the timeout.

        [Conversation with @ci-fixer](argus://teammates/\(ciFixerId)/threads/th-ask)
        """)
  }

  /// The hand-off's card, opened: its answer and the link to its conversation.
  public static var askTeammateCall: RemoteToolCall {
    let json = GalleryJSON.encode(askTeammate)
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(json.utf8))
  }

  /// A user message that recorded the teammates its `@handle`s named, by handle and id.
  private static func mentioning(_ message: [String: Any], _ teammates: [String: String]) -> [String: Any] {
    var message = message
    message["teammates"] = teammates.sorted { $0.key < $1.key }.map { ["handle": $0.key, "teammate_id": $0.value] }
    return message
  }

  /// The handles the transcript draws as pills, as the app hands them down.
  public static var mentionTargets: [String: TeammateMentions.Target] {
    Dictionary(
      teammateModels.map { ($0.handle, TeammateMentions.Target(id: $0.id, name: $0.name)) },
      uniquingKeysWith: { first, _ in first })
  }

  private static var dutyReport: [[String: Any]] {
    [
      [
        "id": "d0", "role": "user", "text_blocks": ["Review requested finished"], "tool_calls": [],
        "timestamp": t(10),
        "duty_run": [
          "automation_id": "review-requested", "automation_name": "Review requested", "run_id": "run-7781",
          "status": "succeeded",
        ],
      ],
      assistant(
        "d1", 11,
        text: [
          """
          Reviewed #7781, the Ubuntu 26.04 runner bump, and I'd request changes. The diff itself is clean — 113 \
          `runs-on` lines across 35 workflows, nothing else touched — but the new image breaks 4 CI jobs that pass on main:

          - **Hermes benchmarks** restore a binary cached on 22.04 that links ICU 70; the cache key needs the OS version.
          - **Android C++ tests** don't compile against 26.04's libfmt.
          - **Visual snapshots** drift on font rendering in both shards.

          They didn't mention any of this in the description, so I don't think they ran CI before asking. I left 3 \
          blocking comments. Want me to post them, or soften the snapshot one?
          """
        ]),
      user("d2", 14, "Post them, but make the snapshot one a suggestion."),
      user(
        "d3", 16,
        "Also keep an eye on #checkout-feedback and the beta thread about the new checkout, and drop the Android beta thread."),
      assistant(
        "d4", 17,
        calls: [
          call(
            "d4a", "mcp__argus__follow", ["url": "https://acme.slack.com/archives/C0CHECKOUT"],
            output: selfChange("tc1", "follow", "Now following #checkout-feedback until 29 Dec", catchUp: (["f-checkout"], nil))),
          call(
            "d4c", "mcp__argus__follow", ["url": "https://acme.slack.com/archives/C0BETA/p1734000000000100"],
            output: selfChange(
              "tc3", "follow", "Now following Checkout v2 beta feedback until 29 Dec", catchUp: (["f-beta"], nil))),
          call(
            "d4b", "mcp__argus__unfollow", ["follow_id": "f-android"],
            output: selfChange("tc2", "unfollow", "Stopped following Anyone tried the new checkout on Android yet?")),
        ]),
      assistant("d5", 17, text: ["Done. Want me to look for feedback so far?"]),
      user("d6", 18, "Just on the beta thread."),
      assistant(
        "d7", 18,
        calls: [
          call(
            "d7a", "mcp__argus__catch_up", ["change_id": "tc3"],
            output: selfChange(
              "tc4", "run", "Catching up on Checkout v2 beta feedback", undoable: false,
              catchUp: (["f-beta"], catchUpRunId)))
        ]),
      assistant("d8", 18, text: ["On it. I'll post what people said about the beta here when the run is done."]),
    ]
  }

  /// A teammate's own follow change, as its tool returns it: the line its reply shows with Undo.
  /// A follow offers Catch up (`catchUp` with no run); a catch-up line carries its run.
  private static func selfChange(
    _ id: String, _ action: String, _ line: String, undoable: Bool = true,
    catchUp: (follows: [String], runId: String?)? = nil
  ) -> String {
    var json: [String: Any] = [
      "change_id": id, "kind": "teammate", "action": action, "subject": "CI Fixer", "scope": NSNull(),
      "repo_root": NSNull(), "deltas": [["key": "following", "after": line]], "line": line, "undoable": undoable,
    ]
    if let catchUp { json["catch_up"] = catchUpJSON(catchUp.follows, catchUp.runId) }
    return GalleryJSON.encode(json)
  }

  /// The run CI Fixer's catch-up on the beta thread started.
  public static let catchUpRunId = "run-catch-up"

  private static func catchUpJSON(_ follows: [String], _ runId: String?) -> [String: Any] {
    ["automation_id": "duty-0", "follow_ids": follows, "run_id": runId.map { $0 as Any } ?? NSNull()]
  }

  /// What the host remembers of those changes: the unfollow already undone, the
  /// beta thread's Catch up started, #checkout-feedback's still on offer.
  public static var teammateSelfChanges: [String: Any] {
    let change = { (id: String, action: String, undone: Bool, catchUp: [String: Any]?) -> [String: Any] in
      var json: [String: Any] = [
        "id": id, "kind": "teammate", "action": action, "scope": NSNull(), "repo_root": NSNull(),
        "subject": "CI Fixer", "deltas": [], "undoable": action != "run", "undone": undone, "at": 0,
      ]
      if let catchUp { json["catch_up"] = catchUp }
      return json
    }
    return [
      "changes": [
        change("tc1", "follow", false, catchUpJSON(["f-checkout"], nil)),
        change("tc2", "unfollow", true, nil),
        change("tc3", "follow", false, catchUpJSON(["f-beta"], catchUpRunId)),
        change("tc4", "run", false, catchUpJSON(["f-beta"], catchUpRunId)),
      ]
    ]
  }

  private static var woke: [[String: Any]] {
    [
      wake("w0", 20, "agent", "A background agent finished"),
      assistant(
        "w1", 21,
        text: ["The iOS agent is done: the teammate screen builds and its gallery story renders in both themes."]),
      wake("w2", 50, "scheduled", "Scheduled check-in"),
      assistant("w3", 51, text: ["Nothing left to do: all three platforms are in and committed."]),
    ]
  }

  /// The muted notes a plan limit leaves: a move to another account, then a scheduled continue, short and long.
  private static var limitNotes: [[String: Any]] {
    [
      note("n0", 14, "account", "Switched to the Work account"),
      user("n1", 14, "continue"),
      assistant("n2", 15, text: ["Back on it: the iPad gallery story is next."]),
      note("n3", 16, "limit", "Continuing at 16:00"),
      note("n4", 17, "limit", "Your Claude plan reached its limit. This chat carries on at 16:00, when the plan resets."),
    ]
  }

  private static func note(_ id: String, _ minute: Double, _ kind: String, _ label: String) -> [String: Any] {
    [
      "id": id, "role": "system", "text_blocks": [label], "tool_calls": [], "timestamp": t(minute),
      "note": ["kind": kind],
    ]
  }

  private static func wake(_ id: String, _ minute: Double, _ reason: String, _ label: String) -> [String: Any] {
    [
      "id": id, "role": "system", "text_blocks": [label], "tool_calls": [], "timestamp": t(minute),
      "wake": ["reason": reason],
    ]
  }

  private static var handedOff: [[String: Any]] {
    [
      [
        "id": "h0", "role": "system", "text_blocks": ["Continued on Codex from Claude Code"], "tool_calls": [],
        "timestamp": t(14),
        "handoff": ["from_agent_id": "gallery-claude", "from_runner": "Claude Code", "to_runner": "Codex"],
      ],
      user("h1", 14, "Continue where Claude Code left off."),
      assistant(
        "h2", 15, text: ["Picking up from the capped transcript: the Mac rows are done, the iOS build is next."],
        calls: [
          call(
            "h3", "Bash", ["command": "git status --short"],
            output: " M clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentTranscriptView.swift"),
          call(
            "h4", "Bash",
            [
              "command":
                "xcodebuild -project clients/apple/ArgusRemote.xcodeproj -scheme ArgusRemote -destination 'generic/platform=iOS Simulator' build"
            ], output: "** BUILD SUCCEEDED **"),
        ]),
      assistant(
        "h5", 17,
        text: [
          "The iOS build passes with the transcript in the reading column. Left from the todo list: the changeset."
        ]),
    ]
  }

  private static var conversation: [[String: Any]] {
    [
      user(
        "u1", 0,
        LinkedProjects.buildPreamble(
          paths: ["/Users/dev/Projects/Grove", "/Users/dev/Projects/conductor"],
          message:
            "The transcript on the iPad stretches edge to edge while the composer is capped. Put both in the reading column, like the Mac."
        )
      ),
      assistant("m1", 2, text: ["I'll start with how the Mac lays out its column, then compare the phone's rows."]),
      assistant(
        "m2", 4,
        calls: [
          call(
            "c1", "Grep", ["pattern": "readingColumn", "path": "clients/apple"],
            output: """
              clients/apple/ArgusDesktop/Shell/Transcript/TranscriptTableRows.swift:36
              clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MacChatInputView.swift:65
              clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PhoneChatInputView.swift:63
              """),
          call(
            "c2", "Read",
            ["file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusUI/Sources/ArgusUI/DesignSystem/ReadingColumn.swift"],
            output: "1\timport SwiftUI\n2\t\n3\tpublic enum ReadingColumn {\n4\t  public static let maxWidth: CGFloat = 700\n5\t  public static let gutter: CGFloat = 20\n6\t}"),
          call(
            "c3", "Read",
            ["file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentTranscriptView.swift"],
            output: "1\timport ArgusCore\n2\timport SwiftUI\n3\t\n4\tpublic struct AgentTranscriptView: View {"),
        ]),
      assistant(
        "m3", 6, text: ["The rows sit in a plain `LazyVStack`. Capping it there keeps the scroll view full width."],
        calls: [
          call(
            "c4", "Edit",
            [
              "file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentTranscriptView.swift",
              "old_string": "        .padding(theme.space)\n      }",
              "new_string": "        .padding(theme.space)\n        .frame(maxWidth: ReadingColumn.maxWidth)\n        .frame(maxWidth: .infinity)\n      }",
            ], output: "The file has been updated.")
        ]),
      assistant(
        "m4", 9,
        calls: [
          call(
            "c5", "Bash",
            [
              "command": "xcodebuild -project clients/apple/ArgusRemote.xcodeproj -scheme ArgusRemote -destination 'generic/platform=iOS Simulator' build | tail -3",
              "description": "Build the iOS app",
            ],
            output: "AgentTranscriptView.swift:88:9: error: cannot find 'ReadingColumn' in scope\n** BUILD FAILED **",
            error: true),
          call(
            "c6", "Bash",
            [
              "command": "xcodebuild -project clients/apple/ArgusRemote.xcodeproj -scheme ArgusRemote -destination 'generic/platform=iOS Simulator' build | tail -1",
              "description": "Build the iOS app again",
            ],
            output: "** BUILD SUCCEEDED **"),
        ]),
    ]
  }

  /// The widths as a page to share, then a short reply pointing at it.
  private static var published: [[String: Any]] {
    [
      assistant(
        "a1", 12, text: ["Both builds pass. I put the widths on a page you can share with design."],
        calls: [
          call(
            "a2", "Artifact",
            [
              "file_path": "/Users/dev/Projects/Argus/.claude/artifacts/ipad-reading-column.html", "icon": "ruler",
              "description": "Transcript and composer widths on every iPhone and iPad, before and after.",
            ],
            output: "Published ipad-reading-column.html at https://claude.ai/code/artifact/5b0d7c4e-2f61-4a8e-9c3d-8e1f2a7b6c90 (version 1).")
        ]),
      assistant("a3", 13, text: ["The page also shows Split View, where the column gives way to the full width."]),
    ]
  }

  static var finalAnswer: [String: Any] {
    assistant(
      "m5", 12,
      text: [
        """
        The transcript now reads in the same column as the composer on the iPad.

        ## What changed
        - **`AgentTranscriptView`** caps its rows at `ReadingColumn.maxWidth` (700pt) and centres them, so the scroll view still scrolls from the screen's edge.
        - The stopped footer follows the same column.
        - Phones are unchanged: 440pt is narrower than the column.

        ```swift
        LazyVStack(alignment: .leading, spacing: 10) { … }
          .padding(theme.space)
          .frame(maxWidth: ReadingColumn.maxWidth)
          .frame(maxWidth: .infinity)
        ```

        | Device | Width | Column |
        |---|---|---|
        | iPhone SE | 320pt | 288pt |
        | iPhone 17 Pro Max | 440pt | 408pt |
        | iPad Pro 13" | 1032pt | 700pt |
        | iPad in Split View | Whatever the other app leaves it, from a third of the screen up to two thirds | The column, or the full width when that is narrower |

        Both builds pass. See `clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentTranscriptView.swift:88`.
        """
      ])
  }

  private static var working: [[String: Any]] {
    [
      finalAnswer,
      user("u2", 20, "Good. Now make the assistant replies read like the Mac's: no grey box around them."),
      assistant(
        "m6", 22, text: ["Looking at the Mac's message row first."],
        calls: [
          call(
            "c7", "Read",
            ["file_path": "/Users/dev/Projects/Argus/clients/apple/ArgusDesktop/Shell/Transcript/TranscriptRows.swift"],
            output: "1\timport ArgusUI\n2\timport SwiftUI"),
          call(
            "c8", "Bash", ["command": "swift test --package-path clients/apple/ArgusUI", "description": "Run ArgusUI tests"],
            status: "running"),
        ]),
    ]
  }

  private static var subagents: [[String: Any]] {
    [
      finalAnswer,
      user("u2", 20, "Find every other screen that still stretches on the iPad, and keep the gallery rendering meanwhile."),
      assistant(
        "m6", 22, text: ["I'll send an explorer through the screens and start the gallery in the background."],
        calls: [
          call(
            "c9", "Agent",
            [
              "subagent_type": "Explore", "description": "Find stretched iPad screens",
              "prompt": "List every ArgusRemote screen whose content isn't capped to ReadingColumn.maxWidth.",
            ],
            status: "running",
            children: [
              ["kind": "text", "text": "Searching ArgusRemote/Screens for scroll views."],
              [
                "kind": "tool_use",
                "tool_call": call("c9a", "Glob", ["pattern": "clients/apple/ArgusRemote/Screens/*.swift"], output: "AgentView.swift\nStoppedAgentView.swift\nSessionDetailsView.swift"),
              ],
              [
                "kind": "tool_use",
                "tool_call": call("c9b", "Grep", ["pattern": "ScrollView", "path": "clients/apple/ArgusRemote/Screens"], status: "running"),
              ],
            ]),
          call(
            "c10", "Bash",
            ["command": "pnpm gallery transcript --ios --device \"iPad Pro 13-inch (M5)\"", "run_in_background": true, "description": "Render the iPad gallery"],
            output: "Command running in background with ID: b7f2c1",
            background: ["status": "running", "started_at": t(23)]),
          call(
            "c11", "Bash",
            ["command": "pnpm gallery transcript", "run_in_background": true, "description": "Render the Mac gallery"],
            output: "Command running in background with ID: b7f2c0",
            background: ["status": "completed", "started_at": t(23), "duration_ms": 41_000]),
        ]),
    ]
  }

  // MARK: Decisions

  private static var bashPermission: [String: Any] {
    call(
      "p1", "Bash",
      [
        "command": "rm -rf ~/Library/Developer/Xcode/DerivedData/ArgusRemote-*",
        "description": "Clear stale derived data",
      ], status: "pending")
  }

  private static var secretRequest: [String: Any] {
    call(
      "p4", "mcp__argus__request_secret",
      [
        "label": "adb pairing code",
        "reason": "Pair the Pixel 9 over Wi-Fi so I can install the debug build.",
        "delivery": "file",
      ], status: "pending")
  }

  private static var question: [String: Any] {
    call(
      "p2", "AskUserQuestion",
      [
        "questions": [
          [
            "question": "How wide should the iPad transcript be?", "header": "Width", "multiSelect": false,
            "options": [
              ["label": "Reading column", "description": "700pt, centred, as on the Mac"],
              ["label": "Full width", "description": "Edge to edge, as it is now"],
              ["label": "Follow the split view", "description": "Capped only when the sidebar is hidden"],
            ],
          ]
        ]
      ], status: "pending")
  }

  private static var plan: [String: Any] {
    call(
      "p3", "ExitPlanMode",
      [
        "plan": """
          ## Cap the iPad transcript

          1. Cap `AgentTranscriptView`'s rows at `ReadingColumn.maxWidth`, centred.
          2. Put the stopped footer's content in the same column.
          3. Render `transcript/*` on the iPhone and the iPad, both themes.
          4. Add a patch changeset.
          """
      ], status: "pending")
  }

  /// The question a resumed agent's previous run never got answered, as its card gets it.
  public static var expiredQuestionCall: RemoteToolCall {
    let json = GalleryJSON.encode(expired(question))
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(json.utf8))
  }

  /// How the host settles a prompt nobody can answer any more.
  private static func expired(_ call: [String: Any]) -> [String: Any] {
    var call = call
    call["status"] = "done"
    call["expired"] = true
    call["result_blocks"] = [["type": "text", "text": "Not answered"]]
    return call
  }

  private static func pending(_ call: [String: Any]) -> [String: Any] {
    assistant("m6", 14, text: ["Before I rebuild, the derived data needs clearing."], calls: [call])
  }

  // MARK: Builders

  /// Minutes after the chat started, in epoch milliseconds.
  /// Minute 0 is 32 minutes ago, so a running turn's "Working for" reads like a real one.
  static func t(_ minutes: Double) -> Double {
    let start = (Date().timeIntervalSince1970 / 60).rounded(.down) - 32
    return (start + minutes) * 60_000
  }

  static func user(_ id: String, _ minute: Double, _ text: String) -> [String: Any] {
    ["id": id, "role": "user", "text_blocks": [text], "tool_calls": [], "timestamp": t(minute)]
  }

  static func assistant(
    _ id: String, _ minute: Double, text: [String] = [], calls: [[String: Any]] = []
  ) -> [String: Any] {
    ["id": id, "role": "assistant", "text_blocks": text, "tool_calls": calls, "timestamp": t(minute)]
  }

  static func call(
    _ id: String, _ name: String, _ input: [String: Any], output: String? = nil, error: Bool = false,
    status: String? = nil, children: [[String: Any]]? = nil, background: [String: Any]? = nil
  ) -> [String: Any] {
    var raw: [String: Any] = [
      "id": id, "name": name, "input": input,
      "result_blocks": output.map { [["type": "text", "text": $0]] } ?? [],
      "status": status ?? (error ? "error" : "done"),
    ]
    if error { raw["is_error"] = true }
    if let children { raw["children"] = children }
    if let background { raw["background"] = background }
    return raw
  }
}
