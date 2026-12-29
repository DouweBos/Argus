import ArgusKit
import SwiftUI

/// A custom widget's colours in both schemes: its accent, the tinted surface
/// under it, and the status tones. The tones are twins of ArgusUI's `Theme`
/// success, warning and error, which the widget extension can't link.
public enum WidgetPalette {
  public static func accent(_ accent: ArgusProtocol.WidgetAccent, scheme: ColorScheme) -> Color {
    let (light, dark): (UInt32, UInt32) =
      switch accent {
      case .graphite: (0x5B6170, 0xA9AFBC)
      case .green: (0x16A34A, 0x34D399)
      case .indigo: (0x4F46E5, 0x8B93FF)
      case .orange: (0xE0621A, 0xFF9548)
      case .pink: (0xD6336C, 0xF472B6)
      case .purple: (0x7C3AED, 0xB18CFF)
      case .red: (0xDC2C49, 0xFF5A72)
      case .teal: (0x0E8F86, 0x2DD4BF)
      case .yellow: (0xA87900, 0xFACC15)
      default: (0x2F7FE0, 0x5AA9FF)
      }
    return Color(widgetHex: scheme == .light ? light : dark)
  }

  /// The widget's own surface: the scheme's card colour washed with the accent.
  public static func surface(_ accent: ArgusProtocol.WidgetAccent, scheme: ColorScheme) -> some View {
    let tint = Self.accent(accent, scheme: scheme)
    return ZStack {
      Color(widgetHex: scheme == .light ? 0xFFFFFF : 0x1C1C1F)
      LinearGradient(
        colors: [tint.opacity(scheme == .light ? 0.14 : 0.22), tint.opacity(scheme == .light ? 0.04 : 0.07)],
        startPoint: .topLeading, endPoint: .bottomTrailing)
    }
  }

  public static func tone(_ tone: ArgusProtocol.WidgetTone?, scheme: ColorScheme) -> Color {
    switch tone {
    case .ok?: Color(widgetHex: scheme == .light ? 0x00A884 : 0x00D4AA)
    case .warn?: Color(widgetHex: scheme == .light ? 0xC77700 : 0xFFB340)
    case .fail?: Color(widgetHex: scheme == .light ? 0xDC2C49 : 0xFF4466)
    default: .secondary
    }
  }

  /// The "couldn't refresh" dot.
  public static func warning(scheme: ColorScheme) -> Color { tone(.warn, scheme: scheme) }
}

extension Color {
  init(widgetHex hex: UInt32) {
    self.init(
      .sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255, opacity: 1)
  }
}
