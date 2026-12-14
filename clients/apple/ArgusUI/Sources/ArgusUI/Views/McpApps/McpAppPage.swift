import Foundation

/// The document an MCP Apps view runs as: its own HTML with a Content Security
/// Policy put first in its head, so the network reaches only what the server declared.
public enum McpAppPage {
  /// The handler the view's `postMessage` goes to.
  public static let handlerName = "mcpApp"

  /// Runs before the view's own scripts: the view posts to `window.parent`, which for a
  /// top-level page is the page itself, so its posts go to Argus and Argus's replies
  /// arrive as `message` events from it.
  public static let bridgeScript = """
    (() => {
      const handler = window.webkit.messageHandlers.\(handlerName);
      window.postMessage = (message) => handler.postMessage(JSON.stringify(message));
      window.__argusDeliver = (json) =>
        window.dispatchEvent(new MessageEvent("message", { data: JSON.parse(json), source: window }));
    })();
    """

  public static func document(html: String, connectDomains: [String], resourceDomains: [String]) -> String {
    var meta = "<meta http-equiv=\"Content-Security-Policy\" content=\"\(csp(connect: connectDomains, resources: resourceDomains))\">"
    // Without one, a phone lays the view out at desktop width and shrinks it.
    if html.range(of: #"<meta[^>]+name=["']?viewport"#, options: [.regularExpression, .caseInsensitive]) == nil {
      meta += "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
    }
    for tag in [#"<head(\s[^>]*)?>"#, #"<html(\s[^>]*)?>"#] {
      guard let open = html.range(of: tag, options: [.regularExpression, .caseInsensitive]) else { continue }
      return String(html[..<open.upperBound]) + meta + String(html[open.upperBound...])
    }
    return meta + html
  }

  static func csp(connect: [String], resources: [String]) -> String {
    let res = origins(resources)
    let conn = origins(connect)
    func list(_ base: String, _ extra: [String]) -> String { ([base] + extra).joined(separator: " ") }
    return [
      "default-src 'none'",
      list("script-src 'unsafe-inline' 'unsafe-eval' blob: data:", res),
      list("style-src 'unsafe-inline' data:", res),
      list("img-src data: blob:", res),
      list("font-src data:", res),
      list("media-src data: blob:", res),
      conn.isEmpty ? "connect-src 'none'" : list("connect-src", conn),
      "base-uri 'none'",
      "form-action 'none'",
    ].joined(separator: "; ")
  }

  /// Plain origins only (`https://*.example.com:8443`); anything that could add a directive is dropped.
  static func origins(_ domains: [String]) -> [String] {
    domains.filter { $0.range(of: #"^(https?|wss?)://(\*\.)?[A-Za-z0-9.-]+(:\d{1,5})?$"#, options: .regularExpression) != nil }
  }
}
