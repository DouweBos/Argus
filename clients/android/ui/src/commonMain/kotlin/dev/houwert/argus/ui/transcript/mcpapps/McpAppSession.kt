package dev.houwert.argus.ui.transcript.mcpapps

import dev.houwert.argus.kit.json.numberValue
import dev.houwert.argus.kit.json.objectValue
import dev.houwert.argus.kit.json.stringValue
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import kotlinx.serialization.json.Json

/**
 * One loaded view's conversation with Argus, shared by the platforms' web views: they hand it what
 * the page posts and run the scripts it hands back. Main thread only.
 */
class McpAppSession(
  var call: RemoteToolCall,
  var context: McpAppBridge.Context,
  var onResize: (Double) -> Unit,
  /** Runs a script in the page. */
  private val run: (String) -> Unit,
) {
  private val bridge = McpAppBridge()
  private var sized = false

  fun receive(raw: String) {
    val message = runCatching { Json.parseToJsonElement(raw) }.getOrNull().objectValue
    if (message?.get("method").stringValue == McpAppPage.CONTENT_HEIGHT) {
      val height = message?.get("params").objectValue?.get("height").numberValue
      if (!sized && height != null && height > 0) onResize(height)
      return
    }
    deliver(bridge.receive(raw, call, context))
  }

  fun update(call: RemoteToolCall) {
    this.call = call
    deliver(bridge.update(call))
  }

  /** Once the document has loaded: measures it in case the view never reports its size. */
  fun loaded() {
    if (!sized) run(McpAppPage.MEASURE_SCRIPT)
  }

  private fun deliver(outputs: List<McpAppBridge.Output>) {
    for (output in outputs) {
      when (output) {
        is McpAppBridge.Output.Send -> run(McpAppPage.deliverScript(output.json))
        is McpAppBridge.Output.Resize -> {
          sized = true
          onResize(output.height)
        }
      }
    }
  }
}
