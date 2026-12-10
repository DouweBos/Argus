import ArgusKit
import Foundation

/// What resumed a stopped agent, for the host's telemetry.
public typealias AgentResumeVia = ArgusProtocol.MethodsTypes.AgentsResumeParamsVia

/// A message line that matched a chat search; its offsets are UTF-16, as JavaScript counts them.
public typealias ChatHistoryMatch = ArgusProtocol.MethodsTypes.AgentsHistorySearchResultResultsItemMessageMatchesItem

extension ChatHistoryMatch {
  /// The snippet around its hit, offsets clamped to the text.
  public var parts: (before: String, hit: String, after: String) {
    let text = snippet as NSString
    let start = min(max(matchStart, 0), text.length)
    let end = min(max(matchEnd, start), text.length)
    return (
      text.substring(to: start), text.substring(with: NSRange(location: start, length: end - start)),
      text.substring(from: end)
    )
  }
}

/// A project's saved chats: listed per session, searched, deleted and resumed.
/// Live agents are never here — the host leaves them to `agents.list`.
extension HostStore {
  /// A session's past chats, newest first; nil when the host couldn't be asked.
  public func chatHistory(for session: RemoteSession) async -> [RemoteStoppedAgent]? {
    guard backend != nil else { return nil }
    await loadStoppedAgents(repoRoot: session.repoRoot)
    return chats(in: session)
  }

  /// What `chatHistory(for:)` last found, without asking again.
  public func chats(in session: RemoteSession) -> [RemoteStoppedAgent]? {
    stoppedByRepo[session.repoRoot]?
      .filter { $0.belongs(toSession: session.id, branch: session.branch) }
      .sorted { $0.endedAt > $1.endedAt }
  }

  public func stoppedChat(repoRoot: String, historyId: String) -> RemoteStoppedAgent? {
    stoppedByRepo[repoRoot]?.first { $0.historyId == historyId }
  }

  /// Message hits across the repo's saved chats, by history id; titles are the caller's to match.
  public func searchChatHistory(repoRoot: String, query: String) async -> [String: [ChatHistoryMatch]]? {
    let query = query.trimmingCharacters(in: .whitespaces)
    guard let backend, !query.isEmpty else { return nil }
    guard
      let result = try? await backend.request(
        .agentsHistorySearch,
        ArgusProtocol.MethodsTypes.AgentsHistorySearchParams(repoRoot: repoRoot, query: query),
        as: ArgusProtocol.MethodsTypes.AgentsHistorySearchResult.self)
    else { return nil }
    return Dictionary(
      result.results.map { ($0.historyId, $0.messageMatches) }, uniquingKeysWith: { first, _ in first })
  }

  /// The chats a search shows: titles narrow at once, the host's hits (`hits`, for `query`) once they arrive.
  public nonisolated static func filterChats(
    _ chats: [RemoteStoppedAgent], query: String, hits: (query: String, matches: [String: [ChatHistoryMatch]])?
  ) -> [RemoteStoppedAgent] {
    let needle = query.trimmingCharacters(in: .whitespaces)
    guard !needle.isEmpty else { return chats }
    guard let hits, hits.query == needle else {
      return chats.filter { $0.title.localizedCaseInsensitiveContains(needle) }
    }
    return chats.filter { hits.matches[$0.historyId] != nil }
  }

  /// Delete saved chats, then re-read the list so every view follows.
  public func deleteChatHistory(repoRoot: String, historyIds: [String]) async {
    guard let backend else { return }
    for id in historyIds {
      do {
        try await backend.request(
          .agentsHistoryDelete,
          ArgusProtocol.MethodsTypes.AgentsHistoryDeleteParams(repoRoot: repoRoot, historyId: id),
          as: ArgusProtocol.MethodsTypes.AgentsHistoryDeleteResult.self)
      } catch {
        report(error)
        break
      }
    }
    await loadStoppedAgents(repoRoot: repoRoot)
  }

  /// A new agent on the chat's Claude session, runner, model, mode and effort; the host seeds its transcript.
  public func resumeChat(_ chat: RemoteStoppedAgent, sessionId: String) async -> RemoteAgentStatus? {
    await resume(
      sessionId: sessionId, ref: chat.runnerSessionId, runnerId: chat.runnerId, model: chat.model,
      mode: chat.permissionMode, effort: chat.effort)
  }

  /// The agent a link names (an automation run's): itself while live, else its
  /// saved chat resumed in a new agent. `spawned` when it had to be resumed.
  public func openAgent(_ agentId: String, in session: RemoteSession) async -> (agentId: String, spawned: Bool)? {
    await loadAgents(repoRoot: session.repoRoot)
    let live = Set(agents(inSession: session).map(\.agentId))
    if live.contains(agentId) { return (agentId, false) }
    if let resumed = resumedAs[agentId], live.contains(resumed) { return (resumed, false) }
    // The host lists only chats whose agent is gone.
    await loadStoppedAgents(repoRoot: session.repoRoot)
    guard let chat = stoppedByRepo[session.repoRoot]?.first(where: { $0.agentId == agentId }),
      let agent = await resumeChat(chat, sessionId: session.id)
    else { return nil }
    resumedAs[agentId] = agent.agentId
    return (agent.agentId, true)
  }

  /// A stopped agent picks up again only once its runner reported a session to resume.
  public func canResume(agentId: String) -> Bool {
    statusByAgent[agentId]?.runnerSessionId != nil
  }

  /// Brings a stopped agent back on its own id, so its tab, title, pin and transcript stay put.
  /// Throws the host's refusal (the disk still full). A host too old for it, or one that has
  /// forgotten the agent, gets a new agent on its conversation instead, under a new id.
  public func resumeAgent(_ agentId: String, via: AgentResumeVia) async throws -> RemoteAgentStatus? {
    guard let backend, canResume(agentId: agentId) else { return nil }
    struct Result: Decodable { let agent: RemoteAgentStatus }
    do {
      let result = try await backend.request(
        .agentsResume, ArgusProtocol.MethodsTypes.AgentsResumeParams(agentId: agentId, via: via), as: Result.self)
      goneAgents.remove(agentId)
      apply(result.agent)
      return result.agent
    } catch let error where Self.needsNewAgent(error) {
      return await resumeInNewAgent(agentId)
    }
  }

  nonisolated static func needsNewAgent(_ error: Error) -> Bool {
    if unsupportedMethod(error) != nil { return true }
    guard case Transport.TransportError.gateway(let payload) = error else { return false }
    return payload.isNotFound
  }

  /// A new agent in the same session, on the stopped one's conversation, runner, model, mode and effort.
  private func resumeInNewAgent(_ agentId: String) async -> RemoteAgentStatus? {
    guard let status = statusByAgent[agentId], let ref = status.runnerSessionId else { return nil }
    let resumed = await resume(
      sessionId: status.sessionId, ref: ref, runnerId: status.runnerId, model: status.model,
      mode: status.permissionMode, effort: status.effort ?? effortByAgent[agentId])
    if let resumed { notePinMoved(from: agentId, to: resumed) }
    return resumed
  }

  /// A mode the gateway can't spawn (`trusted`) falls back to the host's default.
  private func resume(
    sessionId: String, ref: String, runnerId: String?, model: String?, mode: String?, effort: String?
  ) async -> RemoteAgentStatus? {
    guard
      let agent = await spawnAgent(
        sessionId: sessionId, model: model, permissionMode: mode.flatMap(RemotePermissionMode.init(rawValue:)),
        resumeSessionId: ref, runnerId: runnerId)
    else { return nil }
    if let effort { await applyEffort(agentId: agent.agentId, level: effort) }
    return agent
  }
}
