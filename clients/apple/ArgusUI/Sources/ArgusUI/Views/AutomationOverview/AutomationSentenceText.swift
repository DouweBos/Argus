import ArgusCore
import SwiftUI

/// An `AutomationSentence` as one run of text whose linked parts open their settings page.
public struct AutomationSentenceText: View {
  @Environment(\.theme) private var theme
  let sentence: AutomationSentence
  let open: (AutomationSection) -> Void

  public init(_ sentence: AutomationSentence, open: @escaping (AutomationSection) -> Void) {
    self.sentence = sentence
    self.open = open
  }

  public var body: some View {
    Text(attributed)
      .fixedSize(horizontal: false, vertical: true)
      .environment(
        \.openURL,
        OpenURLAction { url in
          guard url.scheme == Self.scheme, let page = url.host().flatMap(AutomationSection.init(rawValue:)) else {
            return .systemAction
          }
          open(page)
          return .handled
        })
  }

  private static let scheme = "argus-automation-page"

  private var attributed: AttributedString {
    var result = AttributedString()
    for part in sentence.parts {
      var piece = AttributedString(part.text)
      if let page = part.page {
        piece.link = URL(string: "\(Self.scheme)://\(page.rawValue)")
        piece.foregroundColor = theme.text
        piece.underlineStyle = Text.LineStyle(pattern: .dot, color: theme.textMuted)
      }
      result += piece
    }
    return result
  }
}
