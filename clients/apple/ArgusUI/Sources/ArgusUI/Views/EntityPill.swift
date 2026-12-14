import ArgusCore
import SwiftUI

extension EntityLink.Kind {
  /// The glyph a pill leads with; the same one the screen it opens uses where it has one.
  public var symbol: String {
    switch self {
    case .agent: Icon.agent
    case .session: Icon.branch
    case .automation: Icon.automations
    case .run: "play.circle"
    case .teammate: Icon.teammates
    case .assistant: Icon.assistant
    case .pullRequest: Icon.pullRequest
    case .issue: Icon.issue
    case .proposal: Icon.proposal
    case .blueprint: Icon.blueprint
    case .device: Icon.devices
    case .settings: Icon.settings
    case .usage: Icon.usage
    case .inbox: Icon.inbox
    case .screen: Icon.link
    case .commit: "smallcircle.filled.circle"
    case .branch: Icon.branch
    }
  }
}

/// Opens an `argus://` link tapped in rendered text, in-app. Unset, it opens like any other URL.
public struct OpenEntityLinkAction {
  let handler: @MainActor (EntityLink) -> Void

  public init(_ handler: @escaping @MainActor (EntityLink) -> Void) {
    self.handler = handler
  }

  @MainActor public func callAsFunction(_ link: EntityLink) { handler(link) }
}

extension EnvironmentValues {
  @Entry public var openEntityLink: OpenEntityLinkAction?
}

/// Marks a pill's runs, so `EntityPillRenderer` draws its capsule behind them.
struct EntityLinkAttribute: TextAttribute {
  let index: Int
}

enum EntityPillText {
  /// `attributed` as text, each `argus://` link swapped for a pill; nil when it has none.
  static func text(_ attributed: AttributedString, size: CGFloat, theme: Theme) -> Text? {
    let runs = attributed.runs[\.link]
    guard runs.contains(where: { $0.0.flatMap(EntityLink.init(url:)) != nil }) else { return nil }
    var out = Text(verbatim: "")
    var index = 0
    for (link, range) in runs {
      guard let entity = link.flatMap(EntityLink.init(url:)) else {
        out = Text("\(out)\(Text(AttributedString(attributed[range])))")
        continue
      }
      var label = AttributedString(attributed[range])
      label.foregroundColor = theme.text
      label.underlineStyle = nil
      let icon: Text =
        if let state = entity.pullRequestState {
          Text(Image(PullRequestGlyph.octicon(state: state, isDraft: false), bundle: .module))
            .font(.scaled(size: size - 3, weight: .semibold))
            .foregroundStyle(PullRequestGlyph.color(state: state, isDraft: false, theme: theme))
        } else {
          Text(Image(systemName: entity.kind.symbol))
            .font(.scaled(size: size - 3, weight: .semibold))
            .foregroundStyle(theme.accent)
        }
      // No-break pads keep the glyph on its label's line; they carry the link so the whole pill is tappable.
      var pad = AttributedString("\u{202F}")
      pad.link = link
      let pill = Text("\(Text(pad))\(icon)\(Text(pad))\(Text(label))\(Text(pad))")
        .customAttribute(EntityLinkAttribute(index: index))
      out = Text("\(out)\(pill)")
      index += 1
    }
    return out
  }
}

/// Draws a rounded capsule behind each pill's runs, line by line, then the text over it.
struct EntityPillRenderer: TextRenderer {
  let fill: Color
  let stroke: Color

  func draw(layout: Text.Layout, in context: inout GraphicsContext) {
    for line in layout {
      var rects: [Int: CGRect] = [:]
      for run in line {
        guard let mark = run[EntityLinkAttribute.self] else { continue }
        rects[mark.index] = (rects[mark.index] ?? .null).union(run.typographicBounds.rect)
      }
      for rect in rects.values {
        let path = Path(roundedRect: rect.insetBy(dx: 0, dy: -1), cornerRadius: 5)
        context.fill(path, with: .color(fill))
        context.stroke(path, with: .color(stroke), lineWidth: 0.5)
      }
      context.draw(line)
    }
  }
}

extension View {
  /// Pill capsules for any `argus://` links in `source`; plain text keeps the system renderer.
  @ViewBuilder func entityPills(in source: String, theme: Theme) -> some View {
    if source.contains("argus://") {
      textRenderer(EntityPillRenderer(fill: theme.bgTertiary, stroke: theme.border))
    } else {
      self
    }
  }
}

#Preview("Entity pills") {
  MarkdownView(text: """
    Started [Nightly disk sweep](argus://automations/a1/runs/r1) and handed the fix to \
    [Fix login crash](argus://sessions/s1/agents/a2). [Ada](argus://teammates/t1) owns it now; \
    shortcuts are in [Keyboard settings](argus://settings/keyboard).
    """)
    .padding()
    .frame(width: 360)
}
