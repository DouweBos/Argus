import ArgusKit
import Foundation

/// Control-scoped session actions: create, rename, delete, land work.
extension HostStore {

  // MARK: Sessions

  @discardableResult
  public func createSession(
    repoRoot: String, branch: String, description: String,
    useExistingBranch: Bool? = nil, baseBranch: String? = nil, parentSessionId: String? = nil,
    prompt: String? = nil,
    model: String? = nil, permissionMode: RemotePermissionMode? = nil, runnerId: String? = nil,
    linearIssue: String? = nil, githubIssue: String? = nil, images: [RemoteImageAttachment]? = nil,
    claudeAccountId: String? = nil
  ) async -> RemoteSession? {
    guard let backend else { return nil }
    struct Params: Encodable {
      let repo_root: String
      let branch: String
      let description: String
      let use_existing_branch: Bool?
      let base_branch: String?
      /// Stacks the session on this one: it branches from its branch.
      let parent_session_id: String?
      let prompt: String?
      /// What the prompted agent starts on; nil leaves it to the computer.
      let model: String?
      let permission_mode: String?
      let runner_id: String?
      /// The computer branches on Linear's name and puts the issue in front of `prompt`.
      let linear_issue: String?
      /// As `linear_issue`, for the project's GitHub repository: branches on `42-<title>`.
      let github_issue: String?
      let images: [RemoteImageAttachment]?
      /// Pinned from the start; nil or `""` follows the computer's default.
      let claude_account_id: String?
    }
    struct Result: Decodable { let session: RemoteSession }
    do {
      let session = try await backend.request(
        .sessionsCreate,
        Params(
          repo_root: repoRoot, branch: branch, description: description,
          use_existing_branch: useExistingBranch, base_branch: baseBranch,
          parent_session_id: parentSessionId, prompt: prompt,
          model: model, permission_mode: permissionMode?.rawValue, runner_id: runnerId,
          linear_issue: linearIssue, github_issue: githubIssue, images: images,
          claude_account_id: claudeAccountId),
        as: Result.self
      ).session
      creatingSessions[session.id] = session
      sessionsByRepo[repoRoot] = [session] + (sessionsByRepo[repoRoot] ?? []).filter { $0.id != session.id }
      // A setup that fails at once announces it before this reply lands, so re-list to catch it.
      await loadSessions(repoRoot: repoRoot)
      return session
    } catch {
      report(error)
      return nil
    }
  }

  /// Hand a plan to a fresh session. The computer starts the agent once the
  /// worktree is ready, so backgrounding the phone can't strand the plan.
  public func handOffPlan(repoRoot: String, plan: String) async {
    let prompt = "Implement the following plan:\n\n\(plan)"
    await createSession(repoRoot: repoRoot, branch: "", description: prompt, prompt: prompt)
  }

  // MARK: Landing work

  /// Stage everything and commit. Returns git's own output, or nil when it
  /// refused — the message is already on `lastError` by then.
  public func commit(
    sessionId: String, message: String, amend: Bool = false, signOff: Bool = false,
    sign: Bool = false
  ) async -> String? {
    guard let backend else { return nil }
    struct Params: Encodable {
      let session_id: String
      let message: String
      /// Omitted unless set, so an older computer never sees a key it rejects.
      let amend: Bool?
      let sign_off: Bool?
      let sign: Bool?
    }
    struct Result: Decodable { let output: String }
    do {
      let output = try await backend.request(
        .sessionsCommit,
        Params(
          session_id: sessionId, message: message, amend: amend ? true : nil,
          sign_off: signOff ? true : nil, sign: sign ? true : nil),
        as: Result.self
      ).output
      hooks.track(.workLanded(action: amend ? .amend : .commit, success: true))
      hooks.track(
        .commitComposed(
          hasDescription: CommitMessage(parsing: message).hasDescription, signOff: signOff,
          signed: sign))
      await loadGitStatus(sessionId: sessionId)

      return output
    } catch {
      report(error, scope: "session:commit")
      hooks.track(.workLanded(action: amend ? .amend : .commit, success: false))

      return nil
    }
  }

  /// Claude's message for the staged changes, or every uncommitted one with
  /// `allChanges`, in the style set on the computer. Throws for the composer to show.
  public func draftCommitMessage(sessionId: String, allChanges: Bool = false) async throws -> CommitMessage? {
    guard let backend else { return nil }
    struct Params: Encodable {
      let session_id: String
      let all_changes: Bool?
    }
    struct Result: Decodable {
      let subject: String
      let body: String
    }
    let draft = try await backend.request(
      .sessionsDraftCommitMessage,
      Params(session_id: sessionId, all_changes: allChanges ? true : nil),
      as: Result.self)
    return CommitMessage(summary: draft.subject, description: draft.body)
  }

  /// Who a session's commits are authored as, and whether they can be signed.
  public struct CommitIdentity: Decodable, Sendable, Equatable {
    public let name: String
    public let email: String
    public let can_sign: Bool

    public init(name: String, email: String, can_sign: Bool) {
      self.name = name
      self.email = email
      self.can_sign = can_sign
    }

    /// `Name <email>`, or nil when git has neither.
    public var label: String? {
      switch (name.isEmpty, email.isEmpty) {
      case (true, true): nil
      case (false, true): name
      case (true, false): email
      case (false, false): "\(name) <\(email)>"
      }
    }
  }

  /// Nil from an older computer that doesn't know the method — the composer
  /// then just doesn't show who commits.
  public func commitIdentity(sessionId: String) async -> CommitIdentity? {
    guard let backend else { return nil }
    struct Params: Encodable { let session_id: String }
    return try? await backend.request(
      .sessionsCommitIdentity, Params(session_id: sessionId), as: CommitIdentity.self)
  }

  public struct PushResult: Decodable, Sendable {
    public let branch: String
    public let remote: String
    /// GitHub's "create a PR" link, when the push printed one.
    public let pr_url: String?
  }

  @discardableResult
  public func push(sessionId: String) async -> PushResult? {
    guard let backend else { return nil }
    struct Params: Encodable { let session_id: String }
    do {
      let result = try await backend.request(
        .sessionsPush, Params(session_id: sessionId), as: PushResult.self)
      hooks.track(.workLanded(action: .push, success: true))
      await loadGitStatus(sessionId: sessionId)

      return result
    } catch {
      report(error, scope: "session:push")
      hooks.track(.workLanded(action: .push, success: false))

      return nil
    }
  }

  /// Empty means the merge would go through.
  public func mergeBlockers(sessionId: String) async -> [String] {
    guard let backend else { return [] }
    struct Params: Encodable { let session_id: String }
    struct Result: Decodable { let blockers: [String] }
    guard let result = try? await backend.request(
      .sessionsMergeBlockers, Params(session_id: sessionId), as: Result.self) else { return [] }

    return result.blockers
  }

  /// Files a merge into the base would conflict on; empty when it's clean,
  /// and on computers too old to say (the merge still refuses then).
  public func mergeConflicts(sessionId: String) async -> [String] {
    guard let backend else { return [] }
    struct Params: Encodable { let session_id: String }
    struct Result: Decodable { let files: [String] }
    return (try? await backend.request(
      .sessionsMergeConflicts, Params(session_id: sessionId), as: Result.self))?.files ?? []
  }

  /// Starts an agent that rebases onto the base and resolves the conflicts.
  /// Returns its id, to open it.
  public func fixConflicts(sessionId: String) async -> String? {
    guard let backend else { return nil }
    struct Params: Encodable { let session_id: String }
    struct Result: Decodable { let agent_id: String }
    do {
      let result = try await backend.request(
        .sessionsFixConflicts, Params(session_id: sessionId), as: Result.self)
      if let repoRoot = sessionsByRepo.first(where: { $0.value.contains { $0.id == sessionId } })?.key {
        await loadAgents(repoRoot: repoRoot)
      }
      return result.agent_id
    } catch {
      report(error, scope: "session:merge")
      return nil
    }
  }

  /// What a merge does to the session's commits. Squashing rewrites history
  /// the agent wrote, so the phone asks rather than assuming.
  public enum MergeStrategy: String, Sendable {
    case keep
    case squash

    public var label: String {
      switch self {
      case .keep: "Keep every commit"
      case .squash: "Squash into one commit"
      }
    }
  }

  @discardableResult
  public func mergeIntoBase(sessionId: String, strategy: MergeStrategy) async -> Bool {
    guard let backend else { return false }
    struct Params: Encodable {
      let session_id: String
      let strategy: String
    }
    do {
      try await backend.request(
        .sessionsMergeBase, Params(session_id: sessionId, strategy: strategy.rawValue),
        as: IgnoredResult.self)
      hooks.track(
        .workLanded(action: .merge, success: true, strategy: strategy.rawValue))
      mergedSessionIds.insert(sessionId)
      await loadGitStatus(sessionId: sessionId)

      return true
    } catch {
      report(error, scope: "session:merge")
      hooks.track(
        .workLanded(action: .merge, success: false, strategy: strategy.rawValue))

      return false
    }
  }

  // MARK: Scratch pads

  /// Create a scratch pad and start its agent, so there is a chat to land in.
  public func createScratchPad() async -> RemoteAgentStatus? {
    guard let backend else { return nil }
    struct Params: Encodable { let name: String? }
    struct Result: Decodable { let session: RemoteSession }
    do {
      let pad = try await backend.request(
        .scratchPadsCreate, Params(name: nil), as: Result.self
      ).session
      await loadScratchPads()
      return await spawnAgent(sessionId: pad.id)
    } catch {
      report(error)
      return nil
    }
  }

  /// A read-only agent in a new scratch pad that diagnoses a problem with
  /// Argus from the computer's logs and drafts an issue. `entry` nil asks.
  public func startTriage(
    _ entry: NotificationsLog.Entry?
  ) async -> RemoteAgentStatus? {
    guard let backend else { return nil }
    struct Params: Encodable {
      let message: String?
      let level: String?
      let source: String?
    }
    struct Result: Decodable {
      let session: RemoteSession
      let agent: RemoteAgentStatus
    }
    do {
      let result = try await backend.request(
        .triageStart,
        Params(
          message: entry.map { String($0.message.prefix(8000)) }, level: entry?.level.rawValue,
          source: entry?.source.map { String($0.prefix(200)) }),
        as: Result.self)
      statusByAgent[result.agent.agentId] = result.agent
      await loadScratchPads()
      return result.agent
    } catch {
      report(error)
      return nil
    }
  }

  /// The pad's agent to open: its newest live one, else a fresh one when this
  /// phone may start agents.
  public func scratchPadAgent(_ pad: RemoteSession) async -> RemoteAgentStatus? {
    guard let backend else { return nil }
    struct Params: Encodable { let session_id: String }
    struct Result: Decodable { let agents: [RemoteAgentStatus] }
    let agents = (try? await backend.request(
      .agentsList, Params(session_id: pad.id), as: Result.self))?.agents ?? []
    for agent in agents { statusByAgent[agent.agentId] = agent }
    if let live = agents
      .filter({ $0.status != .stopped })
      .max(by: { ($0.createdAt ?? 0) < ($1.createdAt ?? 0) })
    {
      return live
    }
    return hasControl ? await spawnAgent(sessionId: pad.id) : nil
  }

  /// Deleting a pad removes its folder too — there is no branch to keep.
  public func deleteScratchPad(id: String) async {
    guard let backend else { return }
    struct Params: Encodable { let id: String }
    do {
      try await backend.request(.sessionsDelete, Params(id: id), as: IgnoredResult.self)
      await loadScratchPads()
    } catch { report(error) }
  }

  /// `deleteBranch` nil keeps what a failed delete asked for; `skipTeardown`
  /// is "delete anyway" after the project's teardown commands failed.
  public func deleteSession(
    id: String, repoRoot: String, deleteBranch: Bool? = false, skipTeardown: Bool = false
  ) async {
    guard let backend else { return }
    struct Params: Encodable {
      let id: String
      let delete_branch: Bool?
      let skip_teardown: Bool?
    }
    do {
      try await backend.request(
        .sessionsDelete,
        Params(id: id, delete_branch: deleteBranch, skip_teardown: skipTeardown ? true : nil),
        as: IgnoredResult.self)
      mergedSessionIds.remove(id)
      await loadSessions(repoRoot: repoRoot)
      await loadAgents(repoRoot: repoRoot)
    } catch { report(error) }
  }

  public func renameSession(id: String, repoRoot: String, name: String) async {
    guard let backend else { return }
    struct Params: Encodable {
      let id: String
      let display_name: String
    }
    do {
      try await backend.request(
        .sessionsRename, Params(id: id, display_name: name), as: IgnoredResult.self)
      hooks.track(.sessionRenamed(target: "session"))
      // A scratch pad lives in its own list, not under its repo root's sessions.
      if scratchPads.contains(where: { $0.id == id }) { await loadScratchPads() } else { await loadSessions(repoRoot: repoRoot) }
    } catch { report(error) }
  }

  /// Point a session at a different base branch. The computer refuses a
  /// remote-tracking ref like `origin/main` — only a local branch can be
  /// fast-forwarded onto.
  public func setBaseBranch(id: String, baseBranch: String) async {
    guard let backend else { return }
    struct Params: Encodable {
      let id: String
      let base_branch: String
    }
    do {
      try await backend.request(
        .sessionsSetBaseBranch, Params(id: id, base_branch: baseBranch),
        as: IgnoredResult.self)
      hooks.track(.sessionRenamed(target: "base"))
      if let repoRoot = repoRoot(forSessionId: id) {
        await loadSessions(repoRoot: repoRoot)
      }
    } catch { report(error, scope: "session:base_branch") }
  }

  public func renameSessionBranch(id: String, repoRoot: String, branch: String) async {
    guard let backend else { return }
    struct Params: Encodable {
      let id: String
      let branch: String
    }
    do {
      try await backend.request(
        .sessionsRenameBranch, Params(id: id, branch: branch), as: IgnoredResult.self)
      hooks.track(.sessionRenamed(target: "branch"))
      await loadSessions(repoRoot: repoRoot)
    } catch { report(error) }
  }

  /// Re-run setup for a session whose setup failed. The computer records
  /// the outcome itself, so the phone sends no telemetry.
  public func retrySessionSetup(id: String, repoRoot: String) async {
    guard let backend else { return }
    struct Params: Encodable { let id: String }
    do {
      try await backend.request(.sessionsRetrySetup, Params(id: id), as: IgnoredResult.self)
      await loadSessions(repoRoot: repoRoot)
    } catch { report(error, scope: "session:retry_setup") }
  }

  /// Unblock a session after its failed setup step was fixed by hand.
  public func markSessionReady(id: String, repoRoot: String) async {
    guard let backend else { return }
    struct Params: Encodable { let id: String }
    do {
      try await backend.request(.sessionsMarkReady, Params(id: id), as: IgnoredResult.self)
      await loadSessions(repoRoot: repoRoot)
    } catch { report(error, scope: "session:mark_ready") }
  }

  /// Wake the session's agent on its PR's CI results, conflicts and comments, or stop.
  /// The computer records it, so the phone sends no telemetry.
  public func setPullRequestWatched(sessionId: String, repoRoot: String, watching: Bool) async {
    guard let backend else { return }
    struct Params: Encodable {
      let session_id: String
      let watching: Bool
    }
    do {
      try await backend.request(
        .sessionsWatchPullRequest, Params(session_id: sessionId, watching: watching), as: IgnoredResult.self)
      await loadSessions(repoRoot: repoRoot)
    } catch { report(error, scope: "session:watch_pull_request") }
  }

  // MARK: Triage

  /// Set its workflow status, nil following its pull request again. `note` nil keeps the note, empty clears it.
  /// The computer records it, so the phone sends no telemetry.
  public func setSessionStatus(_ session: RemoteSession, status: RemoteSessionWorkflowStatus?, note: String? = nil) async {
    guard let backend else { return }
    struct Params: Encodable {
      let session_id: String
      let status: String?
      let note: String?

      func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(session_id, forKey: .session_id)
        try c.encode(status, forKey: .status)
        try c.encodeIfPresent(note, forKey: .note)
      }
      enum CodingKeys: String, CodingKey { case session_id, status, note }
    }
    do {
      try await backend.request(
        .sessionsSetStatus, Params(session_id: session.id, status: status?.rawValue, note: note),
        as: IgnoredResult.self)
      await reloadTriaged(session)
    } catch { report(error, scope: "session:set_status") }
  }

  /// Archive it out of the lists, its worktree kept, or restore it.
  public func setSessionArchived(_ session: RemoteSession, archived: Bool) async {
    guard let backend else { return }
    struct Params: Encodable {
      let session_id: String
      let archived: Bool
    }
    do {
      try await backend.request(
        .sessionsArchive, Params(session_id: session.id, archived: archived), as: IgnoredResult.self)
      await reloadTriaged(session)
    } catch { report(error, scope: "session:archive") }
  }

  /// Remove its folder to free up space, once everything in it is on the remote. A refusal lands on
  /// `pauseRefusal`, every reason in it; an accepted pause runs on the computer, shown by `pauseTransition`.
  public func pauseSession(_ session: RemoteSession) async {
    guard let backend else { return }
    do {
      let result = try await backend.request(
        .sessionsPause, ArgusProtocol.MethodsTypes.SessionsPauseParams(sessionId: session.id),
        as: ArgusProtocol.PauseSessionResult.self)
      if result.accepted {
        await reloadTriaged(session)
      } else {
        pauseRefusal = PauseRefusalNotice(
          sessionName: session.displayName ?? session.branch, messages: result.refusals.map(\.message))
      }
    } catch { report(error, scope: "session:pause") }
  }

  /// Check a paused session's branch out again and run setup. A branch gone from the remote fails with why.
  public func resumeSession(_ session: RemoteSession) async {
    guard let backend else { return }
    do {
      try await backend.request(
        .sessionsResume, ArgusProtocol.MethodsTypes.SessionsResumeParams(sessionId: session.id),
        as: IgnoredResult.self)
      await reloadTriaged(session)
    } catch { report(error, scope: "session:resume") }
  }

  public func clearPauseRefusal() { pauseRefusal = nil }

  /// Every archived session and scratch pad, the most recently archived first.
  public var archivedSessions: [RemoteSession] {
    (sessionsByRepo.values.joined() + scratchPads)
      .filter(\.isArchived)
      .sorted { ($0.archivedAt ?? 0) > ($1.archivedAt ?? 0) }
  }

  /// Mark as Unread (it waits under Needs you until opened) or Mark as Read.
  public func setSessionUnread(_ session: RemoteSession, unread: Bool) async {
    guard let backend else { return }
    struct Params: Encodable {
      let session_id: String
      let unread: Bool
    }
    do {
      try await backend.request(
        .sessionsSetUnread, Params(session_id: session.id, unread: unread), as: IgnoredResult.self)
      await reloadTriaged(session)
    } catch { report(error, scope: "session:set_unread") }
  }

  /// Hide it until `until`, when the computer brings it back with a notification; nil unsnoozes.
  public func snoozeSession(_ session: RemoteSession, until: Date?) async {
    guard let backend else { return }
    struct Params: Encodable {
      let session_id: String
      let until: Double?

      func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(session_id, forKey: .session_id)
        try c.encode(until, forKey: .until)
      }
      enum CodingKeys: String, CodingKey { case session_id, until }
    }
    let millis = until.map { ($0.timeIntervalSince1970 * 1000).rounded() }
    do {
      try await backend.request(
        .sessionsSnooze, Params(session_id: session.id, until: millis), as: IgnoredResult.self)
      await reloadTriaged(session)
    } catch { report(error, scope: "session:snooze") }
  }

  private func reloadTriaged(_ session: RemoteSession) async {
    if session.kind == .scratchPad { await loadScratchPads() } else { await loadSessions(repoRoot: session.repoRoot) }
  }

  // MARK: Mentions

  public func listFiles(sessionId: String) async -> [String] {
    guard let backend else { return [] }
    struct Params: Encodable { let session_id: String }
    struct Result: Decodable { let files: [String] }
    let result = try? await backend.request(
      .sessionsFiles, Params(session_id: sessionId), as: Result.self)
    return result?.files ?? []
  }

  /// The teammates `@` can bring into a chat: every one, paused or not, or none while teammates are off.
  public func mentionableTeammates() async -> [ArgusProtocol.Teammate] {
    guard let backend,
      let result = try? await backend.request(ArgusProtocol.Methods.TeammatesList.self, .init()),
      result.enabled != false
    else { return [] }
    return result.teammates.map(\.teammate)
  }

  public func resolveMentionPath(sessionId: String, query: String) async -> RemoteMentionPathResult? {
    guard let backend else { return nil }
    struct Params: Encodable {
      let session_id: String
      let query: String
    }
    return try? await backend.request(
      .sessionsResolveMentionPath, Params(session_id: sessionId, query: query),
      as: RemoteMentionPathResult.self)
  }
}

/// A refused pause, every reason on its own line ("1 commit isn't pushed yet").
public struct PauseRefusalNotice: Equatable, Sendable {
  public let sessionName: String
  public let messages: [String]

  public init(sessionName: String, messages: [String]) {
    self.sessionName = sessionName
    self.messages = messages
  }
}
