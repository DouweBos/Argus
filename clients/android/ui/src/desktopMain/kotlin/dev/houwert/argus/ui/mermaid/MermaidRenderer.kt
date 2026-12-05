package dev.houwert.argus.ui.mermaid

import dev.datlag.kcef.KCEFBrowser
import dev.houwert.argus.ui.web.BytesResource
import dev.houwert.argus.ui.web.PageRequests
import dev.houwert.argus.ui.web.WebEngine
import java.util.Base64
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.browser.CefMessageRouter
import org.cef.browser.CefRendering
import org.cef.callback.CefQueryCallback
import org.cef.handler.CefLoadHandlerAdapter
import org.cef.handler.CefMessageRouterHandlerAdapter

/**
 * Renders Mermaid diagrams in one off-screen Chromium page, as the phone does in one WebView: the
 * bundled `mermaid.min.js` with no network hands back a PNG, so twenty diagrams cost one browser.
 */
object MermaidRenderer {
  class Diagram(val png: ByteArray, val widthDp: Float, val heightDp: Float, val scale: Float)

  sealed interface Outcome {
    class Rendered(val diagram: Diagram) : Outcome
    data class Invalid(val message: String) : Outcome
  }

  /** Called once per diagram rendered (not a cache hit), with whether it failed. */
  @Volatile var onRender: ((failed: Boolean) -> Unit)? = null

  private data class Key(val source: String, val palette: MermaidPalette)

  private const val ORIGIN = "https://argus-mermaid.invalid/"
  private const val CACHE_LIMIT = 64
  private const val TIMEOUT_MS = 20_000L
  private val cache: MutableMap<Key, Outcome> = java.util.Collections.synchronizedMap(LruMap(CACHE_LIMIT))
  private val inFlight = HashMap<Key, Deferred<Outcome>>()
  private val serial = Mutex()
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
  private var browser: KCEFBrowser? = null
  private var ready: CompletableDeferred<Unit>? = null
  private val pending = java.util.concurrent.ConcurrentHashMap<String, CompletableDeferred<String>>()
  private var counter = 0

  fun cached(source: String, palette: MermaidPalette): Outcome? = cache[Key(source.trim(), palette)]

  suspend fun render(source: String, palette: MermaidPalette): Outcome = withContext(Dispatchers.Main) {
    val key = Key(source.trim(), palette)
    cache[key] ?: (inFlight[key] ?: start(key)).await()
  }

  private fun start(key: Key): Deferred<Outcome> =
    scope.async {
      val outcome = serial.withLock { cache[key] ?: run(key) }
      inFlight.remove(key)
      if (cache[key] == null) {
        cache[key] = outcome
        onRender?.invoke(outcome is Outcome.Invalid)
      }
      outcome
    }.also { inFlight[key] = it }

  private suspend fun run(key: Key): Outcome =
    try {
      counter += 1
      val theme = JsonObject(key.palette.variables.mapValues { JsonPrimitive(it.value) }).toString()
      outcome(call("argusRender(${quote("argus$counter")}, ${quote(key.source)}, $theme)"))
    } catch (error: Exception) {
      if (error is kotlinx.coroutines.CancellationException) throw error
      Outcome.Invalid(error.message ?: "Mermaid couldn't run.")
    }

  private suspend fun call(expression: String): String {
    prepare()
    val view = browser ?: throw IllegalStateException("The renderer isn't ready.")
    counter += 1
    val id = "r$counter"
    val reply = CompletableDeferred<String>()
    pending[id] = reply
    val script = """
      (async () => {
        let result;
        try { result = await $expression; } catch (e) { result = { error: String((e && e.message) || e) }; }
        argusBridge.deliver(${quote(id)}, JSON.stringify(result || {}));
      })(); void 0;
    """.trimIndent()
    view.executeJavaScript(script, ORIGIN, 0)
    return try {
      withTimeoutOrNull(TIMEOUT_MS) { reply.await() } ?: throw IllegalStateException("Mermaid took too long to draw this.")
    } finally {
      pending.remove(id)
    }
  }

  private suspend fun prepare() {
    val waiting = ready ?: CompletableDeferred<Unit>().also {
      ready = it
      try {
        load(it)
      } catch (error: Exception) {
        ready = null
        it.completeExceptionally(error)
      }
    }
    try {
      waiting.await()
    } catch (error: Exception) {
      if (ready === waiting) reset()
      throw error
    }
  }

  private suspend fun load(loaded: CompletableDeferred<Unit>) {
    val library = javaClass.classLoader.getResourceAsStream("mermaid/mermaid.min.js")?.bufferedReader()?.use { it.readText() }
      ?: throw IllegalStateException("Mermaid isn't bundled with this build.")
    val client = WebEngine.newClient()
    val router = CefMessageRouter.create()
    router.addHandler(
      object : CefMessageRouterHandlerAdapter() {
        override fun onQuery(browser: CefBrowser, frame: CefFrame, queryId: Long, request: String, persistent: Boolean, callback: CefQueryCallback): Boolean {
          val message = runCatching { Json.parseToJsonElement(request).jsonObject }.getOrNull() ?: return false
          val id = message["id"]?.jsonPrimitive?.contentOrNull ?: return false
          pending.remove(id)?.complete(message["json"]?.jsonPrimitive?.contentOrNull ?: "{}")
          callback.success("")
          return true
        }
      },
      true,
    )
    client.addMessageRouter(router)
    // Nothing leaves the page: the origin answers with the page, everything else but data: is refused.
    client.addRequestHandler(
      PageRequests(
        answer = { url ->
          when {
            url == ORIGIN -> BytesResource(200, "text/html", MERMAID_PAGE.toByteArray())
            url.startsWith("data:") -> null
            else -> BytesResource.blocked()
          }
        },
        navigate = { url, _ -> url != ORIGIN },
      ),
    )
    var injected = false
    client.addLoadHandler(
      object : CefLoadHandlerAdapter() {
        override fun onLoadEnd(browser: CefBrowser, frame: CefFrame, httpStatusCode: Int) {
          if (!frame.isMain || injected) return
          injected = true
          browser.executeJavaScript("$library\n$MERMAID_GLUE\n$BRIDGE", ORIGIN, 0)
          loaded.complete(Unit)
        }
      },
    )
    val view = client.createBrowser(ORIGIN, CefRendering.OFFSCREEN, true)
    view.createImmediately()
    browser = view
  }

  private fun reset() {
    browser?.let { view ->
      runCatching { view.dispose() }
      runCatching { view.client.dispose() }
    }
    browser = null
    ready = null
    pending.values.forEach { it.completeExceptionally(IllegalStateException("The renderer stopped.")) }
    pending.clear()
  }

  internal fun outcome(json: String): Outcome {
    val result = runCatching { Json.parseToJsonElement(json).jsonObject }.getOrNull() ?: return Outcome.Invalid("Mermaid returned nothing.")
    result["error"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotEmpty() }?.let { return Outcome.Invalid(tidyMermaidError(it)) }
    val png = result["png"]?.jsonPrimitive?.contentOrNull?.let { runCatching { Base64.getDecoder().decode(it) }.getOrNull() }
    val width = result["width"]?.jsonPrimitive?.doubleOrNull
    val height = result["height"]?.jsonPrimitive?.doubleOrNull
    val scale = result["scale"]?.jsonPrimitive?.doubleOrNull
    if (png == null || width == null || height == null || scale == null) return Outcome.Invalid("Mermaid returned nothing.")
    return Outcome.Rendered(Diagram(png, width.toFloat(), height.toFloat(), scale.toFloat()))
  }

  private fun quote(text: String) = JsonPrimitive(text).toString()

  /** What the phone's `addJavascriptInterface` gives the page, over CEF's message router. */
  private const val BRIDGE = """
window.argusBridge = { deliver: (id, json) => window.cefQuery({ request: JSON.stringify({ id, json }), onSuccess: () => {}, onFailure: () => {} }) };
"""

  private class LruMap<K, V>(private val limit: Int) : LinkedHashMap<K, V>(16, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<K, V>?): Boolean = size > limit
  }
}
