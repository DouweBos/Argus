import ArgusCore
import ArgusKit
import SwiftUI

/// A project's colour: the one the user picked, else one from a hash of its path. Same
/// palette, keys and hash as the web and Android apps, so a project wears one colour everywhere.
public enum ProjectAccent {
  /// The palette keys, in the order a path's hash indexes them.
  public static let keys: [ArgusProtocol.ProjectColor] = [
    .blue, .violet, .teal, .amber, .red, .orange, .green, .pink, .cyan, .yellow,
  ]
  static let palette: [UInt32] = [
    0x4D9FFF, 0x7C5CFC, 0x00D4AA, 0xF5A623, 0xFF4466,
    0xFF7A59, 0x22C55E, 0xE879F9, 0x06B6D4, 0xFACC15,
  ]
  /// Deeper twins that hold contrast on a light canvas.
  static let lightPalette: [UInt32] = [
    0x2F7FE0, 0x6346E0, 0x00A888, 0xC7861F, 0xE02E50,
    0xE5603D, 0x16A34A, 0xC24FD6, 0x0891B2, 0xA68A00,
  ]

  /// The project's colour, honouring the one picked on its computer.
  @MainActor
  public static func color(for path: String, scheme: ColorScheme) -> Color {
    color(key(for: path), scheme: scheme)
  }

  /// The picked key, else the hash's.
  @MainActor
  public static func key(for path: String) -> ArgusProtocol.ProjectColor {
    ProjectColors.shared.color(for: path) ?? keys[index(for: path)]
  }

  /// A palette entry in `scheme`; a key from a newer computer reads as blue.
  public static func color(_ key: ArgusProtocol.ProjectColor, scheme: ColorScheme) -> Color {
    let index = keys.firstIndex(of: key) ?? 0
    return Color(hex: scheme == .light ? lightPalette[index] : palette[index])
  }

  public static func label(_ key: ArgusProtocol.ProjectColor) -> String {
    key.rawValue.prefix(1).uppercased() + key.rawValue.dropFirst()
  }

  static func index(for path: String) -> Int {
    guard !path.isEmpty else { return 0 }
    return Int(fnv1a(path) % UInt32(palette.count))
  }

  /// FNV-1a over UTF-16 code units, matching JavaScript's `charCodeAt`.
  static func fnv1a(_ input: String) -> UInt32 {
    var hash: UInt32 = 0x811C_9DC5
    for unit in input.utf16 {
      hash ^= UInt32(unit)
      hash = hash &+ (hash << 1) &+ (hash << 4) &+ (hash << 7) &+ (hash << 8) &+ (hash << 24)
    }
    return hash
  }
}

/// The icon a sidebar folder can wear instead of the plain folder.
public enum ProjectFolderLook {
  public static let icons: [ArgusProtocol.ProjectFolderIcon] = [
    .briefcase, .house, .flask, .star, .globe, .phone, .server, .book, .code, .heart, .bolt, .paintbrush,
  ]

  /// Its SF Symbol; nil for a key from a newer computer, which keeps the plain folder.
  public static func symbol(_ icon: ArgusProtocol.ProjectFolderIcon) -> String? {
    switch icon.rawValue {
    case "briefcase": "briefcase"
    case "house": "house"
    case "flask": "flask"
    case "star": "star"
    case "globe": "globe"
    case "phone": "iphone"
    case "server": "server.rack"
    case "book": "book"
    case "code": "chevron.left.forwardslash.chevron.right"
    case "heart": "heart"
    case "bolt": "bolt"
    case "paintbrush": "paintbrush"
    default: nil
    }
  }

  public static func label(_ icon: ArgusProtocol.ProjectFolderIcon) -> String {
    icon.rawValue.prefix(1).uppercased() + icon.rawValue.dropFirst()
  }

  /// The folder row's symbol: its icon, else the plain folder (filled while folded).
  public static func symbol(for folder: RemoteProjectFolder, open: Bool) -> String {
    if let icon = folder.icon, let symbol = symbol(icon) { return open ? symbol : filled(symbol) }
    return open ? Icon.folder : "folder.fill"
  }

  private static func filled(_ symbol: String) -> String {
    switch symbol {
    case "chevron.left.forwardslash.chevron.right", "server.rack", "iphone", "globe": symbol
    default: symbol + ".fill"
    }
  }
}
