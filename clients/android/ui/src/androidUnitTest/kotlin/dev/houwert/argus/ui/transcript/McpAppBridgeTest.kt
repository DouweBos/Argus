package dev.houwert.argus.ui.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import dev.houwert.argus.ui.transcript.mcpapps.McpAppBridge
import dev.houwert.argus.ui.transcript.mcpapps.McpAppPage
import dev.houwert.argus.ui.transcript.mcpapps.McpAppSession
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class McpAppBridgeTest {
  private val context = McpAppBridge.Context(dark = true, platform = "mobile", hostVersion = "1.0")

  private fun call(status: RemoteToolCallStatus, result: String? = null) = RemoteToolCall(
    "t1", "mcp__draw__draw", mapOf("shape" to JsonPrimitive("circle")),
    resultBlocks = listOfNotNull(result?.let { RemoteToolResultBlock.Text(RemoteToolResultBlockText("text", it)) }),
    status = status,
  )

  private fun decode(output: McpAppBridge.Output): JsonObject = Json.parseToJsonElement((output as McpAppBridge.Output.Send).json).jsonObject

  @Test
  fun initialize() {
    val out = McpAppBridge().receive(
      """{"jsonrpc":"2.0","id":1,"method":"ui/initialize","params":{"protocolVersion":"2026-01-26"}}""",
      call(RemoteToolCallStatus.running), context,
    )
    val result = decode(out[0])["result"]!!.jsonObject
    assertEquals("2026-01-26", result["protocolVersion"]!!.jsonPrimitive.content)
    assertEquals("dark", result["hostContext"]!!.jsonObject["theme"]!!.jsonPrimitive.content)
  }

  @Test
  fun refusesCalls() {
    val out = McpAppBridge().receive(
      """{"jsonrpc":"2.0","id":"x","method":"tools/call","params":{"name":"draw"}}""", call(RemoteToolCallStatus.done), context,
    )
    val message = decode(out[0])
    assertEquals("x", message["id"]!!.jsonPrimitive.content)
    assertEquals(McpAppBridge.REFUSAL, message["error"]!!.jsonObject["message"]!!.jsonPrimitive.content)
    assertEquals(-32601, message["error"]!!.jsonObject["code"]!!.jsonPrimitive.content.toInt())
  }

  @Test
  fun answersPing() {
    val out = McpAppBridge().receive("""{"jsonrpc":"2.0","id":7,"method":"ping"}""", call(RemoteToolCallStatus.done), context)
    assertEquals(JsonObject(emptyMap()), decode(out[0])["result"])
  }

  @Test
  fun sendsInputThenResult() {
    val bridge = McpAppBridge()
    assertTrue(bridge.update(call(RemoteToolCallStatus.running)).isEmpty())
    val first = bridge.receive("""{"jsonrpc":"2.0","method":"ui/notifications/initialized"}""", call(RemoteToolCallStatus.running), context)
    assertEquals(1, first.size)
    assertEquals("ui/notifications/tool-input", decode(first[0])["method"]!!.jsonPrimitive.content)
    assertEquals("circle", decode(first[0])["params"]!!.jsonObject["arguments"]!!.jsonObject["shape"]!!.jsonPrimitive.content)

    val done = call(RemoteToolCallStatus.done, """{"nodes":3}""")
    val second = bridge.update(done)
    assertEquals(1, second.size)
    assertEquals("ui/notifications/tool-result", decode(second[0])["method"]!!.jsonPrimitive.content)
    val params = decode(second[0])["params"]!!.jsonObject
    assertEquals(3.0, params["structuredContent"]!!.jsonObject["nodes"]!!.jsonPrimitive.double, 0.0)
    assertFalse(params.containsKey("isError"))
    assertTrue(bridge.update(done).isEmpty())
  }

  @Test
  fun failedCallIsAnError() {
    val bridge = McpAppBridge()
    bridge.receive("""{"jsonrpc":"2.0","method":"ui/notifications/initialized"}""", call(RemoteToolCallStatus.error, "boom"), context)
      .let { assertEquals(2, it.size) }
    val result = McpAppBridge.toolResult(call(RemoteToolCallStatus.error, "boom"))
    assertEquals(JsonPrimitive(true), result["isError"])
    assertFalse(result.containsKey("structuredContent"))
  }

  @Test
  fun resize() {
    val out = McpAppBridge().receive(
      """{"jsonrpc":"2.0","method":"ui/notifications/size-changed","params":{"width":300,"height":412}}""",
      call(RemoteToolCallStatus.done), context,
    )
    assertEquals(listOf(McpAppBridge.Output.Resize(412.0)), out)
  }

  @Test
  fun measuredHeightOnlyWhenTheViewNeverReportedOne() {
    val heights = mutableListOf<Double>()
    val session = McpAppSession(call(RemoteToolCallStatus.done), context, { heights += it }) {}
    session.receive("""{"jsonrpc":"2.0","method":"argus/content-height","params":{"height":120}}""")
    session.receive("""{"jsonrpc":"2.0","method":"ui/notifications/size-changed","params":{"height":300}}""")
    session.receive("""{"jsonrpc":"2.0","method":"argus/content-height","params":{"height":90}}""")
    assertEquals(listOf(120.0, 300.0), heights)
  }

  @Test
  fun sessionDeliversAsMessageEvents() {
    val scripts = mutableListOf<String>()
    val session = McpAppSession(call(RemoteToolCallStatus.running), context, {}) { scripts += it }
    session.receive("""{"jsonrpc":"2.0","id":1,"method":"ping"}""")
    assertTrue(scripts.single().startsWith("window.__argusDeliver && window.__argusDeliver(\""))
  }
}

class McpAppPageTest {
  @Test
  fun injectsIntoHead() {
    val doc = McpAppPage.document("<!doctype html><html><header></header><head><title>x</title></head></html>", emptyList(), emptyList(), "B()")
    assertTrue(doc.contains("<head><meta http-equiv=\"Content-Security-Policy\""))
    assertTrue(doc.contains("name=\"viewport\""))
    assertTrue(doc.indexOf("<script>B()</script>") < doc.indexOf("<title>"))
  }

  @Test
  fun keepsViewport() {
    val doc = McpAppPage.document("<head><meta name=viewport content=\"width=400\"></head>", emptyList(), emptyList())
    assertFalse(doc.contains("width=device-width"))
  }

  @Test
  fun policy() {
    val csp = McpAppPage.csp(
      connect = listOf("https://api.example.com", "https://x; script-src *"),
      resources = listOf("https://*.cdn.example.com:8443", "'unsafe-hashes'"),
    )
    assertTrue(csp.contains("connect-src https://api.example.com;"))
    assertTrue(csp.contains("https://*.cdn.example.com:8443"))
    assertFalse(csp.contains("script-src *"))
    assertFalse(csp.contains("unsafe-hashes"))
    assertTrue(McpAppPage.csp(emptyList(), emptyList()).contains("connect-src 'none'"))
  }
}
