import ArgusKit
import Foundation

/// Which MCP servers an agent reached, live from its CLI — with several Claude
/// accounts, each agent can see a different set of connectors.
extension HostStore {
  public func loadMcpServers(agentId: String) async {
    guard let backend else { return }
    do {
      let result = try await backend.request(
        .agentsMcpStatus, ArgusProtocol.MethodsTypes.AgentsMcpStatusParams(agentId: agentId),
        as: ArgusProtocol.MethodsTypes.AgentsMcpStatusResult.self)
      mcpServersByAgent[agentId] = AgentMcpServers(result)
      mcpServersErrorByAgent[agentId] = nil
    } catch {
      // A poll that lost its connection keeps what it had and retries on reconnect.
      guard !Self.isQuiet(error) else { return }
      mcpServersErrorByAgent[agentId] = Self.describe(error)
      hooks.errorReported(error, "mcp_status")
    }
  }

  /// The account an agent should run as: its session's pin, else the computer's active account.
  public func expectedClaudeAccountId(agentId: String) -> String? {
    let sessionId = agentsByRepo.values.lazy.flatMap { $0 }.first { $0.agentId == agentId }?.sessionId
    return expectedClaudeAccountId(sessionId: sessionId)
  }

  /// The account a session's agents run as: its pin, else the computer's active account.
  public func expectedClaudeAccountId(sessionId: String?) -> String? {
    if let sessionId, let pin = claudeAccountId(forSessionId: sessionId),
      claudeAccounts?.contains(where: { $0.id == pin }) ?? true
    {
      return pin
    }
    return activeClaudeAccountId
  }

  /// What a view watching an agent's MCP servers should reload on: switching
  /// accounts respawns the agent under the same id, once its turn ends.
  public func mcpServersKey(agentId: String) -> String {
    let status = agentsByRepo.values.lazy.flatMap { $0 }.first { $0.agentId == agentId }?.status
    return "\(agentId):\(expectedClaudeAccountId(agentId: agentId) ?? "-"):\(status.map { "\($0)" } ?? "-")"
  }

  /// Load, then keep reloading while the agent hasn't reached its account yet
  /// or a server is still connecting — the respawn and the connects take a moment.
  public func followMcpServers(agentId: String, interval: Duration = .seconds(2), attempts: Int = 30) async {
    for attempt in 1...max(attempts, 1) {
      await loadMcpServers(agentId: agentId)
      guard let servers = mcpServersByAgent[agentId], mcpServersErrorByAgent[agentId] == nil else { return }
      let expected = expectedClaudeAccountId(agentId: agentId)
      let onAccount = expected == nil || servers.accountId == nil || servers.accountId == expected
      let connecting = servers.servers?.contains { $0.state == .pending } ?? false
      guard attempt < attempts, !onAccount || connecting else { return }
      try? await Task.sleep(for: interval)
      if Task.isCancelled { return }
    }
  }
}

/// One MCP server being reconnected, toggled or signed in to.
public enum McpServerActivity: Sendable, Equatable {
  case working
  /// The sign-in page is open. `callbackExpected`: the agent finishes it itself
  /// (or from a pasted address); false means reconnect once done.
  case signingIn(URL, callbackExpected: Bool)
  case failed(String)
}

public typealias McpServerAction = ArgusProtocol.MethodsTypes.AgentsMcpServerParamsAction

extension HostStore {
  static func mcpServerKey(agentId: String, server: String) -> String { "\(agentId)\u{0}\(server)" }

  public func mcpServerActivity(agentId: String, server: String) -> McpServerActivity? {
    mcpServerActivity[Self.mcpServerKey(agentId: agentId, server: server)]
  }

  /// Acts on one of the agent's MCP servers, as `/mcp` does in a terminal.
  /// Returns the page to open when it's a sign-in.
  @discardableResult
  public func actOnMcpServer(
    agentId: String, server: String, action: McpServerAction, callbackUrl: String? = nil
  ) async -> URL? {
    guard let backend else { return nil }
    let key = Self.mcpServerKey(agentId: agentId, server: server)
    let previous = mcpServerActivity[key]
    mcpServerActivity[key] = .working
    do {
      let result = try await backend.request(
        .agentsMcpServer,
        ArgusProtocol.MethodsTypes.AgentsMcpServerParams(
          agentId: agentId, server: server, action: action, callbackUrl: callbackUrl),
        as: ArgusProtocol.MethodsTypes.AgentsMcpServerResult.self)
      if action == .signIn, let url = result.authUrl.flatMap(URL.init(string:)) {
        mcpServerActivity[key] = .signingIn(url, callbackExpected: result.callbackExpected)
        Task { await followSignIn(agentId: agentId, server: server) }
        return url
      }
      mcpServerActivity[key] = nil
      await followMcpServers(agentId: agentId)
    } catch {
      // A pasted address that didn't take leaves the sign-in open to try again.
      if case .signingIn = previous, action == .finishSignIn {
        mcpServerActivity[key] = previous
      } else {
        mcpServerActivity[key] = .failed(Self.describe(error))
      }
      hooks.errorReported(error, "mcp_server")
    }
    return nil
  }

  public func dismissMcpServerActivity(agentId: String, server: String) {
    mcpServerActivity[Self.mcpServerKey(agentId: agentId, server: server)] = nil
  }

  /// Watches a sign-in until the server connects (the agent reconnects it on
  /// its own) or ten minutes pass.
  func followSignIn(agentId: String, server: String, interval: Duration = .seconds(3)) async {
    let key = Self.mcpServerKey(agentId: agentId, server: server)
    for _ in 0..<200 {
      try? await Task.sleep(for: interval)
      guard case .signingIn = mcpServerActivity[key] else { return }
      await loadMcpServers(agentId: agentId)
      if mcpServersByAgent[agentId]?.servers?.first(where: { $0.name == server })?.state == .connected {
        mcpServerActivity[key] = nil
        return
      }
    }
  }
}
