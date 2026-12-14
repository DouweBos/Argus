package dev.houwert.argus.ui.web

import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.callback.CefCallback
import org.cef.handler.CefRequestHandlerAdapter
import org.cef.handler.CefResourceHandler
import org.cef.handler.CefResourceHandlerAdapter
import org.cef.handler.CefResourceRequestHandler
import org.cef.handler.CefResourceRequestHandlerAdapter
import org.cef.misc.BoolRef
import org.cef.misc.IntRef
import org.cef.misc.StringRef
import org.cef.network.CefRequest
import org.cef.network.CefResponse

/** A response from memory: what a sandboxed page gets instead of the network. */
class BytesResource(
  private val status: Int,
  private val mimeType: String,
  private val bytes: ByteArray,
  private val headers: Map<String, String> = emptyMap(),
) : CefResourceHandlerAdapter() {
  private var offset = 0

  override fun processRequest(request: CefRequest, callback: CefCallback): Boolean {
    callback.Continue()
    return true
  }

  override fun getResponseHeaders(response: CefResponse, length: IntRef, redirectUrl: StringRef) {
    response.status = status
    response.mimeType = mimeType
    if (headers.isNotEmpty()) response.setHeaderMap(headers)
    length.set(bytes.size)
  }

  override fun readResponse(out: ByteArray, bytesToRead: Int, bytesRead: IntRef, callback: CefCallback): Boolean {
    if (offset >= bytes.size) {
      bytesRead.set(0)
      return false
    }
    val count = minOf(bytesToRead, bytes.size - offset)
    System.arraycopy(bytes, offset, out, 0, count)
    offset += count
    bytesRead.set(count)
    return true
  }

  companion object {
    fun blocked() = BytesResource(403, "text/plain", ByteArray(0))
    fun notFound() = BytesResource(404, "text/plain", ByteArray(0))
  }
}

/**
 * Answers a page's requests: [answer] returns the response for a URL, or null to let it through
 * to the network. [navigate] sees main-frame navigations first; true cancels one.
 */
class PageRequests(
  private val answer: (url: String) -> CefResourceHandler?,
  private val navigate: (url: String, userGesture: Boolean) -> Boolean = { _, _ -> false },
) : CefRequestHandlerAdapter() {
  override fun onBeforeBrowse(browser: CefBrowser, frame: CefFrame, request: CefRequest, userGesture: Boolean, isRedirect: Boolean): Boolean =
    frame.isMain && navigate(request.url, userGesture)

  override fun getResourceRequestHandler(
    browser: CefBrowser, frame: CefFrame, request: CefRequest, isNavigation: Boolean, isDownload: Boolean,
    requestInitiator: String?, disableDefaultHandling: BoolRef,
  ): CefResourceRequestHandler = object : CefResourceRequestHandlerAdapter() {
    override fun getResourceHandler(browser: CefBrowser, frame: CefFrame, request: CefRequest): CefResourceHandler? = answer(request.url)
  }
}
