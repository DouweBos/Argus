import Observation
import SwiftUI
import WebKit

/// One Artifact page's web view and what the chrome around it reads: whether
/// it is loading, and reload. The default website data store persists, so a
/// claude.ai sign-in made here lasts.
@MainActor
@Observable
public final class ArtifactPage: NSObject {
  public private(set) var isLoading = false
  public private(set) var failure: String?
  /// A sign-in window the page opened (Google's, say), shown over it until it closes itself.
  public internal(set) var popup: ArtifactPopup?
  public let url: URL
  @ObservationIgnored let webView: WKWebView
  /// Where a link that leaves the page goes; the view hands in its `openURL`.
  @ObservationIgnored var openExternal: ((URL) -> Void)?

  /// Sign-in popups stay in the page; anything else opens in the browser.
  private static let signInHosts = ["claude.ai", "anthropic.com", "accounts.google.com", "appleid.apple.com"]

  public init(url: URL) {
    self.url = url
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .default()
    // Google refuses sign-in from a user agent without Safari's tokens.
    #if os(iOS)
      configuration.applicationNameForUserAgent = "Version/18.0 Mobile/15E148 Safari/604.1"
    #else
      configuration.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15"
    #endif
    webView = WKWebView(frame: .zero, configuration: configuration)
    super.init()
    webView.navigationDelegate = self
    webView.uiDelegate = self
    #if os(macOS)
      webView.setValue(false, forKey: "drawsBackground")
    #else
      webView.isOpaque = false
      webView.backgroundColor = .clear
    #endif
    webView.load(URLRequest(url: url))
  }

  public func reload() {
    failure = nil
    if webView.url == nil { webView.load(URLRequest(url: url)) } else { webView.reload() }
  }

  static func isSignInHost(_ host: String?) -> Bool {
    guard let host else { return false }
    return signInHosts.contains { host == $0 || host.hasSuffix(".\($0)") }
  }
}

extension ArtifactPage: WKNavigationDelegate, WKUIDelegate {
  public func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
    isLoading = true
    failure = nil
  }

  public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    isLoading = false
  }

  public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    finish(with: error)
  }

  public func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error
  ) {
    finish(with: error)
  }

  private func finish(with error: Error) {
    isLoading = false
    // A navigation replaced by another isn't a failure.
    if (error as NSError).code != NSURLErrorCancelled { failure = error.localizedDescription }
  }

  public func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    // Sign-in popups report back to the page that opened them, so they need a real
    // window built from WebKit's configuration; loading them in place loses the opener.
    let url = navigationAction.request.url
    if url == nil || url?.scheme == "about" || Self.isSignInHost(url?.host()) {
      let window = WKWebView(frame: .zero, configuration: configuration)
      window.uiDelegate = self
      popup = ArtifactPopup(webView: window)
      return window
    }
    if let url { openExternal?(url) }
    return nil
  }

  public func webViewDidClose(_ webView: WKWebView) {
    if webView === popup?.webView { popup = nil }
  }
}

/// A window the artifact page opened; identity is the web view's.
public struct ArtifactPopup: Identifiable {
  let webView: WKWebView
  public var id: ObjectIdentifier { ObjectIdentifier(webView) }
}

/// The page itself, sized by its container.
public struct ArtifactWebView: View {
  @Environment(\.openURL) private var openURL
  let page: ArtifactPage

  public init(page: ArtifactPage) { self.page = page }

  public var body: some View {
    @Bindable var page = page
    Representable(webView: page.webView)
      .onAppear { page.openExternal = { openURL($0) } }
      .argusSheet(item: $page.popup) { popup in
        PopupWindow(popup: popup) { page.popup = nil }
      }
  }
}

/// A sign-in window over the artifact; it closes itself once signed in.
private struct PopupWindow: View {
  @Environment(\.theme) private var theme
  let popup: ArtifactPopup
  let close: () -> Void

  var body: some View {
    VStack(spacing: 0) {
      HStack {
        Text("Sign In")
          .font(.scaled(size: 13, weight: .semibold))
          .foregroundStyle(theme.text)
        Spacer()
        IconBtn(systemName: Icon.close, label: "Cancel", size: 12, action: close)
      }
      .padding(.horizontal, 12)
      .frame(height: 40)
      Divider()
      Representable(webView: popup.webView)
    }
    #if os(macOS)
      .frame(width: 520, height: 680)
    #endif
  }
}

#if os(iOS)
  private struct Representable: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ view: WKWebView, context: Context) {}
  }
#else
  private struct Representable: NSViewRepresentable {
    let webView: WKWebView
    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ view: WKWebView, context: Context) {}
  }
#endif
