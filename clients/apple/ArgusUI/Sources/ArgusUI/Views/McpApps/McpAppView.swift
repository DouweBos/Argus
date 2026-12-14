import ArgusCore
import SwiftUI
import WebKit

/// Reads the MCP Apps view of a tool call from wherever the platform can, once per tool.
@MainActor
@Observable
public final class McpAppLoader {
  private let fetch: @MainActor (String) async -> ArgusProtocol.McpAppResource?
  /// A tool name present with nil had no view.
  private var resources: [String: ArgusProtocol.McpAppResource?] = [:]
  private var inFlight: [String: Task<ArgusProtocol.McpAppResource?, Never>] = [:]

  public init(fetch: @escaping @MainActor (String) async -> ArgusProtocol.McpAppResource?) {
    self.fetch = fetch
  }

  public func cached(_ toolName: String) -> ArgusProtocol.McpAppResource? { resources[toolName] ?? nil }

  public func load(_ toolName: String) async -> ArgusProtocol.McpAppResource? {
    if let known = resources[toolName] { return known }
    let task = inFlight[toolName] ?? Task { await fetch(toolName) }
    inFlight[toolName] = task
    let resource = await task.value
    inFlight[toolName] = nil
    resources[toolName] = .some(resource)
    return resource
  }
}

extension EnvironmentValues {
  /// Set where tool calls can show the app their MCP server ships; unset, they never do.
  @Entry public var mcpAppLoader: McpAppLoader?
}

/// The app an MCP tool ships, under its call: loaded when the call is an MCP tool and the platform set a loader.
struct McpAppSlot: View {
  @Environment(\.mcpAppLoader) private var loader
  let call: RemoteToolCall

  @State private var resource: ArgusProtocol.McpAppResource?

  var body: some View {
    if let loader, call.name.hasPrefix("mcp__"), call.pendingPermission != true {
      // A stack, not a Group: a Group with nothing in it never runs its task.
      VStack(spacing: 0) {
        if let shown = resource ?? loader.cached(call.name) {
          McpAppView(resource: shown, call: call)
        }
      }
      .task(id: call.name) { resource = await loader.load(call.name) }
    }
  }
}

/// One MCP Apps view, display-only, in a web view with its own throwaway data store.
public struct McpAppView: View {
  @Environment(\.theme) private var theme
  @Environment(\.colorScheme) private var colorScheme
  let resource: ArgusProtocol.McpAppResource
  let call: RemoteToolCall

  @State private var height: Double = McpAppView.initialHeight

  static let initialHeight: Double = 240
  static let heightRange: ClosedRange<Double> = 40...720

  public init(resource: ArgusProtocol.McpAppResource, call: RemoteToolCall) {
    self.resource = resource
    self.call = call
  }

  public var body: some View {
    McpAppWebView(
      document: McpAppPage.document(
        html: resource.html, connectDomains: resource.connectDomains, resourceDomains: resource.resourceDomains),
      csp: McpAppPage.csp(connect: resource.connectDomains, resources: resource.resourceDomains),
      call: call,
      context: .init(dark: colorScheme == .dark, platform: Self.platform, hostVersion: Self.hostVersion),
      onResize: { height = min(max($0, Self.heightRange.lowerBound), Self.heightRange.upperBound) }
    )
    .frame(height: height)
    .frame(maxWidth: .infinity)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay {
      if resource.prefersBorder != false {
        RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.borderSubtle, lineWidth: 1)
      }
    }
    .accessibilityLabel("App from the tool's MCP server")
  }

  #if os(macOS)
    static let platform = "desktop"
  #else
    static let platform = "mobile"
  #endif

  static var hostVersion: String {
    Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
  }
}

/// `argus-mcp-app://view/` serves the one document, with its CSP as a header too.
enum McpAppScheme {
  static let scheme = "argus-mcp-app"
  static let url = URL(string: "\(scheme)://view/index.html")!
}

@MainActor
final class McpAppCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKURLSchemeHandler {
  var document = ""
  var csp = ""
  var call: RemoteToolCall?
  var context = McpAppBridge.Context(dark: true, platform: McpAppView.platform, hostVersion: "0")
  var onResize: (Double) -> Void = { _ in }
  weak var webView: WKWebView?
  private var bridge = McpAppBridge()
  private var loaded: String?
  private var sized = false

  func update(_ view: WKWebView, document: String, csp: String, call: RemoteToolCall) {
    self.call = call
    self.csp = csp
    if loaded != document {
      loaded = document
      self.document = document
      bridge = McpAppBridge()
      sized = false
      view.load(URLRequest(url: McpAppScheme.url))
    } else {
      deliver(bridge.update(call: call))
    }
  }

  func receive(_ body: Any) {
    guard let raw = body as? String, let call else { return }
    deliver(bridge.receive(raw, call: call, context: context))
  }

  private func deliver(_ outputs: [McpAppBridge.Output]) {
    for output in outputs {
      switch output {
      case .send(let json):
        guard let literal = try? String(decoding: JSONEncoder().encode(json), as: UTF8.self) else { continue }
        webView?.evaluateJavaScript("window.__argusDeliver && window.__argusDeliver(\(literal))")
      case .resize(let height):
        sized = true
        onResize(height)
      }
    }
  }

  // MARK: Scheme

  func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
    guard task.request.url == McpAppScheme.url,
      let response = HTTPURLResponse(
        url: McpAppScheme.url, statusCode: 200, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp])
    else {
      task.didFailWithError(URLError(.fileDoesNotExist))
      return
    }
    task.didReceive(response)
    task.didReceive(Data(document.utf8))
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

  // MARK: Navigation

  /// The view stays on its one document; links don't leave it and nothing opens a window.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if url == McpAppScheme.url, action.navigationType == .other { return .allow }
    if action.targetFrame?.isMainFrame == false, ["about", "data", "blob"].contains(url.scheme ?? "") { return .allow }
    return .cancel
  }

  /// A view that never reports its size gets its content's height once it loads.
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    Task { @MainActor [weak self] in
      try? await Task.sleep(for: .milliseconds(300))
      guard let self, !self.sized,
        let height = try? await webView.evaluateJavaScript(Self.contentHeight) as? Double,
        height > 0
      else { return }
      self.onResize(height)
    }
  }

  /// The body's own height: the document's never drops below the web view's.
  static let contentHeight = """
    (() => { const s = getComputedStyle(document.body);
      return Math.ceil(document.body.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom)); })()
    """

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? { nil }
}

/// Breaks the cycle a content controller would make by holding the coordinator.
private final class McpAppMessageProxy: NSObject, WKScriptMessageHandler {
  weak var coordinator: McpAppCoordinator?

  init(_ coordinator: McpAppCoordinator) { self.coordinator = coordinator }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    let body = message.body
    MainActor.assumeIsolated { coordinator?.receive(body) }
  }
}

@MainActor
private func makeMcpAppWebView(_ coordinator: McpAppCoordinator) -> WKWebView {
  let configuration = WKWebViewConfiguration()
  configuration.websiteDataStore = .nonPersistent()
  configuration.setURLSchemeHandler(coordinator, forURLScheme: McpAppScheme.scheme)
  configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
  let controller = configuration.userContentController
  controller.add(McpAppMessageProxy(coordinator), name: McpAppPage.handlerName)
  controller.addUserScript(
    WKUserScript(source: McpAppPage.bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
  let view = WKWebView(frame: .zero, configuration: configuration)
  view.navigationDelegate = coordinator
  view.uiDelegate = coordinator
  #if os(macOS)
    view.setValue(false, forKey: "drawsBackground")
  #else
    view.isOpaque = false
    view.backgroundColor = .clear
    view.scrollView.isScrollEnabled = false
  #endif
  coordinator.webView = view
  return view
}

#if os(macOS)
  struct McpAppWebView: NSViewRepresentable {
    let document: String
    let csp: String
    let call: RemoteToolCall
    let context: McpAppBridge.Context
    let onResize: (Double) -> Void

    func makeCoordinator() -> McpAppCoordinator { McpAppCoordinator() }

    func makeNSView(context: Context) -> WKWebView { makeMcpAppWebView(context.coordinator) }

    func updateNSView(_ view: WKWebView, context: Context) {
      context.coordinator.context = self.context
      context.coordinator.onResize = onResize
      context.coordinator.update(view, document: document, csp: csp, call: call)
    }
  }
#else
  struct McpAppWebView: UIViewRepresentable {
    let document: String
    let csp: String
    let call: RemoteToolCall
    let context: McpAppBridge.Context
    let onResize: (Double) -> Void

    func makeCoordinator() -> McpAppCoordinator { McpAppCoordinator() }

    func makeUIView(context: Context) -> WKWebView { makeMcpAppWebView(context.coordinator) }

    func updateUIView(_ view: WKWebView, context: Context) {
      context.coordinator.context = self.context
      context.coordinator.onResize = onResize
      context.coordinator.update(view, document: document, csp: csp, call: call)
    }
  }
#endif
