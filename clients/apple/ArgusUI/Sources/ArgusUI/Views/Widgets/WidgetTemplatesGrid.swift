import ArgusCore
import ArgusKit
import SwiftUI

/// The templates, a card each: a live preview on fixture data and what it shows.
/// Tapping one opens a building chat with its prompt filled in.
public struct WidgetTemplatesGrid: View {
  let templates: [ArgusProtocol.WidgetTemplate]
  let pick: (ArgusProtocol.WidgetTemplate) -> Void

  public init(templates: [ArgusProtocol.WidgetTemplate], pick: @escaping (ArgusProtocol.WidgetTemplate) -> Void) {
    self.templates = templates
    self.pick = pick
  }

  public var body: some View {
    LazyVGrid(columns: [GridItem(.adaptive(minimum: 156, maximum: 260), spacing: 12, alignment: .top)], spacing: 12) {
      ForEach(templates, id: \.id) { template in
        WidgetTemplateCard(template: template) { pick(template) }
      }
    }
  }
}

public struct WidgetTemplateCard: View {
  @Environment(\.theme) private var theme
  let template: ArgusProtocol.WidgetTemplate
  let action: () -> Void

  public init(template: ArgusProtocol.WidgetTemplate, action: @escaping () -> Void) {
    self.template = template
    self.action = action
  }

  private static let previewBox = CGSize(width: 132, height: 112)

  public var body: some View {
    let size = template.sizes.preview
    Button(action: action) {
      VStack(alignment: .leading, spacing: 10) {
        CustomWidgetCard(template, size: size, scale: CustomWidgetCard.scale(size, fitting: Self.previewBox))
          .frame(maxWidth: .infinity, minHeight: Self.previewBox.height + 20)
          .background(theme.bgTertiary.opacity(0.6), in: .rect(cornerRadius: theme.radiusSmall))
        VStack(alignment: .leading, spacing: 2) {
          Text(template.title)
            .font(.scaled(size: 13, weight: .semibold))
            .foregroundStyle(theme.text)
            .lineLimit(1)
          Text(template.description)
            .font(.scaled(size: 11.5))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(2, reservesSpace: true)
            .multilineTextAlignment(.leading)
        }
        .padding(.horizontal, 2)
      }
      .padding(8)
      .background(theme.surface, in: .rect(cornerRadius: theme.radius))
      .overlay(RoundedRectangle(cornerRadius: theme.radius).strokeBorder(theme.border))
      .contentShape(.rect(cornerRadius: theme.radius))
    }
    .buttonStyle(.argusPlain)
    .accessibilityHint("Opens a chat with this template's prompt")
  }
}
