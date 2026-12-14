package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.McpAppResource
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import kotlinx.coroutines.CancellationException

/** The app an MCP tool ships, for showing under its call; null when it has none or can't be read. */
suspend fun HostStore.mcpApp(sessionId: String, toolName: String): McpAppResource? {
  val backend = backend ?: return null
  return try {
    backend.request(Methods.McpAppForTool, MethodsTypes.McpAppForToolParams(sessionId, toolName))
  } catch (e: CancellationException) {
    throw e
  } catch (_: Exception) {
    null
  }
}
