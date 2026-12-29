import ArgusCore
import ArgusKit
import ArgusWidgetUI
import SwiftUI

/// A custom widget as the Home Screen draws it, for the app's previews: its
/// accent surface, the OS's margins and corner, at an iPhone's point size, scaled.
public struct CustomWidgetCard: View {
  @Environment(\.colorScheme) private var scheme
  let title: String
  let view: ArgusProtocol.WidgetView?
  let accent: ArgusProtocol.WidgetAccent
  let sizes: [ArgusProtocol.WidgetSize]
  let size: ArgusProtocol.WidgetSize
  let status: ArgusProtocol.WidgetStatus
  let scale: CGFloat

  public init(
    title: String, view: ArgusProtocol.WidgetView?, accent: ArgusProtocol.WidgetAccent,
    sizes: [ArgusProtocol.WidgetSize], size: ArgusProtocol.WidgetSize, status: ArgusProtocol.WidgetStatus,
    scale: CGFloat = 1
  ) {
    self.title = title
    self.view = view
    self.accent = accent
    self.sizes = sizes
    self.size = size
    self.status = status
    self.scale = scale
  }

  public init(_ widget: ArgusProtocol.CustomWidget, size: ArgusProtocol.WidgetSize, scale: CGFloat = 1) {
    self.init(
      title: widget.title, view: widget.view, accent: widget.accent, sizes: widget.sizes, size: size,
      status: widget.status, scale: scale)
  }

  public init(_ template: ArgusProtocol.WidgetTemplate, size: ArgusProtocol.WidgetSize, scale: CGFloat = 1) {
    self.init(
      title: template.title, view: template.view, accent: template.accent, sizes: template.sizes, size: size,
      status: .ok, scale: scale)
  }

  /// A recent iPhone's widget sizes, in points.
  public static func points(_ size: ArgusProtocol.WidgetSize) -> CGSize {
    switch size {
    case .small: CGSize(width: 158, height: 158)
    case .medium: CGSize(width: 338, height: 158)
    default: CGSize(width: 338, height: 354)
    }
  }

  /// The scale that fits a size into `box`.
  public static func scale(_ size: ArgusProtocol.WidgetSize, fitting box: CGSize) -> CGFloat {
    let points = points(size)
    return min(box.width / points.width, box.height / points.height)
  }

  public var body: some View {
    let points = Self.points(size)
    let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
    CustomWidgetRenderer(title: title, view: view, accent: accent, sizes: sizes, size: size, status: status)
      .padding(16)
      .frame(width: points.width, height: points.height)
      .background(WidgetPalette.surface(accent, scheme: scheme))
      .clipShape(shape)
      .overlay(shape.strokeBorder(Color.primary.opacity(scheme == .dark ? 0.1 : 0.06)))
      .scaleEffect(scale, anchor: .topLeading)
      .frame(width: points.width * scale, height: points.height * scale, alignment: .topLeading)
      .accessibilityElement(children: .combine)
      .accessibilityLabel("\(title), \(size.title) widget")
  }
}

extension Array where Element == ArgusProtocol.WidgetSize {
  /// The size a thumbnail shows: small when it has one, else the smallest it has.
  public var preview: ArgusProtocol.WidgetSize { ordered.first ?? .small }
}
