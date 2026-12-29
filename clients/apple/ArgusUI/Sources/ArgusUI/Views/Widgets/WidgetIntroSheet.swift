import ArgusCore
import ArgusKit
import SwiftUI

/// The phones' one-time introduction to custom widgets: a collage of real
/// template widgets, what they can show, then Browse templates or Not now.
public struct WidgetIntroSheet: View {
  @Environment(\.theme) private var theme
  let templates: [ArgusProtocol.WidgetTemplate]
  let browse: () -> Void
  let dismiss: () -> Void

  public init(templates: [ArgusProtocol.WidgetTemplate], browse: @escaping () -> Void, dismiss: @escaping () -> Void) {
    self.templates = templates
    self.browse = browse
    self.dismiss = dismiss
  }

  private static let rows: [(symbol: String, text: String)] = [
    (Icon.pullRequest, "Open PRs, CI on main, release countdowns"),
    ("powerplug", "Data from GitHub, Linear, PostHog and your own scripts"),
    ("paintpalette", "Any color or layout you ask for"),
  ]

  public var body: some View {
    VStack(spacing: 0) {
      // An overlay, so the collage's own width never widens the sheet.
      Color.clear
        .frame(maxWidth: .infinity)
        .frame(height: 280)
        .overlay { WidgetIntroHero(templates: templates) }
        .clipped()
        .overlay(alignment: .topLeading) { closeButton }
      VStack(alignment: .leading, spacing: 0) {
        Text("Beta")
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.accent)
          .padding(.horizontal, 9)
          .padding(.vertical, 3)
          .background(theme.accentSoft, in: Capsule())
        Text("Make your own widgets")
          .font(.scaled(size: 28, weight: .bold))
          .foregroundStyle(theme.text)
          .padding(.top, 12)
        Text("Put what you check every day on your Home Screen.")
          .font(.scaled(size: 16))
          .foregroundStyle(theme.textSecondary)
          .padding(.top, 6)
        VStack(alignment: .leading, spacing: 16) {
          ForEach(Self.rows, id: \.text) { row in
            HStack(spacing: 14) {
              Image(systemName: row.symbol)
                .font(.scaled(size: 18, weight: .medium))
                .foregroundStyle(theme.text)
                .frame(width: 26)
              Text(row.text)
                .font(.scaled(size: 15))
                .foregroundStyle(theme.text)
                .fixedSize(horizontal: false, vertical: true)
            }
          }
        }
        .padding(.top, 24)
        Spacer(minLength: 24)
        VStack(spacing: 10) {
          Button("Browse templates", action: browse).buttonStyle(.capsule)
          Button("Not now", action: dismiss).buttonStyle(.capsuleSecondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 24)
      .padding(.top, 22)
      .padding(.bottom, 20)
    }
    .background(theme.bg)
  }

  private var closeButton: some View {
    Button(action: dismiss) {
      Image(systemName: Icon.close)
        .font(.scaled(size: 14, weight: .semibold))
        .foregroundStyle(theme.text)
        .frame(width: 32, height: 32)
        .background(.regularMaterial, in: Circle())
    }
    .buttonStyle(.argusPlain)
    .padding(16)
    .accessibilityLabel("Close")
  }
}

/// Six real template widgets, tilted and tiled past the edges.
struct WidgetIntroHero: View {
  @Environment(\.theme) private var theme
  let templates: [ArgusProtocol.WidgetTemplate]

  private static let order = [
    "prs-to-review", "ci-main", "release-countdown", "agent-spend", "crash-free", "cycle-progress",
  ]
  private static let scale: CGFloat = 0.78
  private static let gap: CGFloat = 14

  private var picked: [ArgusProtocol.WidgetTemplate] {
    Self.order.compactMap { id in templates.first { $0.id == id && $0.sizes.contains(.small) } }
  }

  var body: some View {
    let tiles = picked
    let side = CustomWidgetCard.points(.small).width * Self.scale
    ZStack {
      LinearGradient(colors: [theme.accentSoft, theme.bgSecondary], startPoint: .top, endPoint: .bottom)
      if !tiles.isEmpty {
        VStack(spacing: Self.gap) {
          ForEach(0..<3, id: \.self) { row in
            HStack(spacing: Self.gap) {
              ForEach(0..<4, id: \.self) { column in
                CustomWidgetCard(tiles[(row * 4 + column + row) % tiles.count], size: .small, scale: Self.scale)
                  .shadow(color: .black.opacity(0.12), radius: 8, y: 4)
              }
            }
            // Every other row shifts by half a tile, so the columns don't line up.
            .offset(x: row.isMultiple(of: 2) ? -side / 2 : 0)
          }
        }
        .rotationEffect(.degrees(-8))
        .offset(y: 10)
      }
    }
    .accessibilityHidden(true)
  }
}
