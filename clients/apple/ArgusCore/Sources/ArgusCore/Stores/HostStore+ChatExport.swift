import ArgusKit
import Foundation

public typealias ChatExportFormat = ArgusProtocol.MethodsTypes.AgentsExportParamsFormat

/// A chat as a file to save or share: an open tab by agent id, a saved chat by repo root and history id.
extension HostStore {
  public struct ChatFile: Sendable {
    public let fileName: String
    public let content: String
  }

  public func exportChat(
    agentId: String? = nil, repoRoot: String? = nil, historyId: String? = nil, format: ChatExportFormat
  ) async throws -> ChatFile {
    guard let backend else { throw Transport.TransportError.notReady }
    let result = try await backend.request(
      .agentsExport,
      ArgusProtocol.MethodsTypes.AgentsExportParams(
        agentId: agentId, repoRoot: repoRoot, historyId: historyId, format: format),
      as: ArgusProtocol.MethodsTypes.AgentsExportResult.self)
    return ChatFile(fileName: result.fileName, content: result.content)
  }
}
