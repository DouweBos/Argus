import ArgusCore
import SwiftUI

/// What the assistant is for, until the first message. Every platform's empty chat says this.
public struct AssistantGreeting: View {
  @Environment(\.theme) private var theme

  public init() {}

  public var body: some View {
    VStack(spacing: 10) {
      Image(systemName: Icon.assistant)
        .font(.scaled(size: 28, weight: .regular))
        .foregroundStyle(theme.accent)
      Text("Argus Assistant")
        .font(.scaled(size: 17, weight: .semibold))
        .foregroundStyle(theme.text)
      Text(Self.line)
        .font(.scaled(size: 13))
        .foregroundStyle(theme.textMuted)
        .multilineTextAlignment(.center)
      VStack(alignment: .leading, spacing: 4) {
        ForEach(Self.examples, id: \.self) { example in
          Text(example).font(.scaled(size: 12)).foregroundStyle(theme.textMuted)
        }
      }
      .padding(.top, 6)
    }
    .padding(24)
    .frame(maxWidth: 360)
  }

  public static let line = "Change a setting, ask how something works, or find a screen."
  public static let examples = [
    "“Switch to the light theme”",
    "“Make the editor font 14”",
    "“Where do I turn off finished banners?”",
  ]
}
