import ArgusUI
import SwiftUI

/// Form sections straight on the window canvas: each a titled block of rows
/// split by hairlines, label and caption left, control right, footer muted
/// under them. No grouped cards. A text field shows its label only inside a
/// `LabeledContent` here, since it lays out outside a `Form`.
struct CanvasForm<Content: View>: View {
  @Environment(\.theme) private var theme
  let content: Content

  init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 30) {
      ForEach(sections: content) { section in
        VStack(alignment: .leading, spacing: 6) {
          if !section.header.isEmpty {
            section.header
              .font(.scaled(size: 13, weight: .semibold))
              .foregroundStyle(theme.text)
              .padding(.bottom, 4)
              .accessibilityAddTraits(.isHeader)
          }
          VStack(alignment: .leading, spacing: 0) {
            ForEach(section.content) { row in
              if row.id != section.content.first?.id {
                Rectangle().fill(theme.borderSubtle).frame(height: 1)
              }
              row
                .padding(.vertical, 9)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
          }
          if !section.footer.isEmpty {
            section.footer
              .font(.scaled(size: 12))
              .foregroundStyle(theme.textMuted)
              .fixedSize(horizontal: false, vertical: true)
              .padding(.top, 2)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .toggleStyle(CanvasToggleStyle())
    .labeledContentStyle(CanvasLabeledContentStyle())
    .textFieldStyle(.roundedBorder)
  }
}

/// Title and caption on the left, the switch at the trailing edge.
private struct CanvasToggleStyle: ToggleStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(alignment: .center, spacing: 16) {
      CanvasLabel { configuration.label }
      Spacer(minLength: 0)
      Toggle(configuration).labelsHidden().toggleStyle(.argusSwitch)
    }
  }
}

private struct CanvasLabeledContentStyle: LabeledContentStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 16) {
      CanvasLabel { configuration.label }
      Spacer(minLength: 0)
      configuration.content
        .frame(maxWidth: 380, alignment: .trailing)
    }
  }
}

/// A row's title, and any caption under it in a quieter tone.
private struct CanvasLabel<Label: View>: View {
  @Environment(\.theme) private var theme
  @ViewBuilder let label: Label

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Group(subviews: label) { lines in
        ForEach(lines) { line in
          if line.id == lines.first?.id {
            line.foregroundStyle(theme.text)
          } else {
            line.font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
          }
        }
      }
    }
    .fixedSize(horizontal: false, vertical: true)
  }
}

extension View {
  /// A free-form text area's outline, so its bounds show on the canvas.
  func canvasFieldBox() -> some View {
    modifier(CanvasFieldBox())
  }
}

private struct CanvasFieldBox: ViewModifier {
  @Environment(\.theme) private var theme

  func body(content: Content) -> some View {
    content
      .padding(8)
      .background(theme.bgSecondary.opacity(0.5), in: .rect(cornerRadius: theme.radiusSmall))
      .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall).strokeBorder(theme.border))
  }
}

/// A text field whose label shows in a grouped form and on the canvas alike:
/// a bare `TextField` keeps its label only inside a `Form`.
struct LabeledField<Field: View, Label: View>: View {
  @ViewBuilder let field: Field
  @ViewBuilder let label: Label

  var body: some View {
    LabeledContent {
      field.labelsHidden()
    } label: {
      label
    }
  }
}

extension LabeledField where Label == Text {
  init(_ title: String, @ViewBuilder field: () -> Field) {
    self.field = field()
    self.label = Text(title)
  }
}
