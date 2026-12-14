package dev.houwert.argus.core.mcpapps

import dev.houwert.argus.kit.protocol.generated.McpAppResource
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest

class McpAppLoaderTest {
  private val app = McpAppResource("ui://charts/bar.html", "<p>chart</p>", emptyList(), emptyList(), true)

  @Test
  fun asksOncePerToolAndSharesTheFetch() = runTest {
    var asked = 0
    val gate = CompletableDeferred<Unit>()
    val loader = McpAppLoader(backgroundScope) { asked += 1; gate.await(); app }
    val first = async { loader.load("mcp__charts__bar") }
    val second = async { loader.load("mcp__charts__bar") }
    testScheduler.runCurrent()
    gate.complete(Unit)
    assertEquals(app, first.await())
    assertEquals(app, second.await())
    assertEquals(app, loader.load("mcp__charts__bar"))
    assertEquals(app, loader.cached("mcp__charts__bar"))
    assertEquals(1, asked)
  }

  @Test
  fun remembersAToolWithoutAnApp() = runTest {
    var asked = 0
    val loader = McpAppLoader(backgroundScope) { asked += 1; null }
    assertNull(loader.load("mcp__plain__tool"))
    assertNull(loader.load("mcp__plain__tool"))
    assertEquals(1, asked)
  }

  @Test
  fun aFailedFetchIsNoApp() = runTest {
    val loader = McpAppLoader(backgroundScope) { error("unreachable") }
    assertNull(loader.load("mcp__down__tool"))
  }
}
