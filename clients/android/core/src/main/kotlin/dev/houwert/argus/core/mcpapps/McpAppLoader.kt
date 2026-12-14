package dev.houwert.argus.core.mcpapps

import dev.houwert.argus.kit.protocol.generated.McpAppResource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async

/**
 * Reads the MCP Apps view of a tool call once per tool name, for one transcript. A fetch runs on
 * [scope], not its caller's, so a row scrolling away doesn't cancel it for the next one.
 */
class McpAppLoader(
  private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
  private val fetch: suspend (toolName: String) -> McpAppResource?,
) {
  /** A tool name present with null had no view. */
  private val resources = HashMap<String, McpAppResource?>()
  private val inFlight = HashMap<String, Deferred<McpAppResource?>>()

  fun cached(toolName: String): McpAppResource? = synchronized(this) { resources[toolName] }

  suspend fun load(toolName: String): McpAppResource? {
    val task = synchronized(this) {
      if (resources.containsKey(toolName)) return resources[toolName]
      inFlight.getOrPut(toolName) {
        scope.async {
          val resource = runCatching { fetch(toolName) }.getOrNull()
          synchronized(this@McpAppLoader) {
            resources[toolName] = resource
            inFlight.remove(toolName)
          }
          resource
        }
      }
    }
    return task.await()
  }
}
