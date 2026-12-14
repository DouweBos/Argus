import ArgusKit
import Foundation

extension HostStore {
  /// The app an MCP tool ships, for showing under its call; nil when it has none or can't be read.
  public func mcpApp(sessionId: String, toolName: String) async -> ArgusProtocol.McpAppResource? {
    guard let backend else { return nil }
    let app = try? await backend.request(
      ArgusProtocol.Methods.McpAppForTool.self, .init(sessionId: sessionId, toolName: toolName))
    return app ?? nil
  }
}
