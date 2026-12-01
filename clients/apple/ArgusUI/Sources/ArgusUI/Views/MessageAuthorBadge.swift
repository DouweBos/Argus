import SwiftUI

/// Where a message's source link points, for telemetry; never the link itself.
public enum MessageSourceKind: String, Sendable {
  case slack, linear, other

  public init(url: URL) {
    let host = url.host()?.lowercased() ?? ""
    func under(_ domain: String) -> Bool { host == domain || host.hasSuffix(".\(domain)") }
    self = under("slack.com") ? .slack : under("linear.app") ? .linear : .other
  }
}

extension EnvironmentValues {
  /// Told when a message's source link opens; each app records it its own way.
  @Entry public var messageSourceOpened: ((MessageSourceKind) -> Void)? = nil
}

/// Who sent a message, linking to the Slack message or Linear comment it came from when there is one.
public struct MessageAuthorBadge: View {
  @Environment(\.openURL) private var openURL
  @Environment(\.messageSourceOpened) private var sourceOpened
  let author: String
  let url: URL?

  public init(author: String, url: String?) {
    self.author = author
    self.url = Self.link(url)
  }

  /// Only a web page opens; anything else leaves the badge plain.
  static func link(_ raw: String?) -> URL? {
    guard let raw, let url = URL(string: raw), let scheme = url.scheme?.lowercased(),
      scheme == "https" || scheme == "http", url.host() != nil
    else { return nil }
    return url
  }

  public var body: some View {
    if let url {
      Button {
        sourceOpened?(MessageSourceKind(url: url))
        openURL(url)
      } label: {
        Badge(label: author)
      }
      .buttonStyle(.argusPlain)
      .help(url.absoluteString)
      .accessibilityAddTraits(.isLink)
    } else {
      Badge(label: author)
    }
  }
}
