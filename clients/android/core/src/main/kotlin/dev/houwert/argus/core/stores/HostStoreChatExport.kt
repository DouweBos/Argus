package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

typealias ChatExportFormat = MethodsTypes.AgentsExportParamsFormat

data class ChatFile(val fileName: String, val content: String)

/** A chat as a file to save or share: an open tab by agent id, a saved chat by repo root and history id. */
suspend fun HostStore.exportChat(
  agentId: String? = null,
  repoRoot: String? = null,
  historyId: String? = null,
  format: ChatExportFormat,
): ChatFile {
  val backend = backend ?: throw TransportException.NotReady()
  val result = backend.request(
    Methods.AgentsExport,
    MethodsTypes.AgentsExportParams(agentId = agentId, repoRoot = repoRoot, historyId = historyId, format = format),
  )
  return ChatFile(result.fileName, result.content)
}
