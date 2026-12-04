import ArgusKit
import SwiftUI

/// A runner's monochrome mark from the host, tinted with the foreground
/// style; a generic glyph when the runner has none.
public struct RunnerIcon: View {
  private let mark: RunnerMark?
  private let size: CGFloat

  public init(_ mark: RunnerMark?, size: CGFloat = 14) {
    self.mark = mark
    self.size = size
  }

  public init(_ icon: ArgusProtocol.RunnerIcon?, size: CGFloat = 14) {
    self.init(icon.map(RunnerMark.init), size: size)
  }

  public var body: some View {
    Group {
      if let mark, let shapes = RunnerMarkShapes.shapes(for: mark) {
        ZStack {
          ForEach(shapes.indices, id: \.self) { i in
            shapes[i].fill(style: FillStyle(eoFill: shapes[i].evenOdd))
          }
        }
      } else {
        Image(systemName: "terminal").resizable().scaledToFit()
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

/// One path of a mark, scaled to fit the frame and centred, keeping its aspect.
struct RunnerMarkShape: Shape {
  let path: Path
  let box: CGRect
  let evenOdd: Bool

  func path(in rect: CGRect) -> Path {
    let scale = min(rect.width / box.width, rect.height / box.height)
    let transform = CGAffineTransform(
      a: scale, b: 0, c: 0, d: scale, tx: rect.midX - box.midX * scale, ty: rect.midY - box.midY * scale)
    return path.applying(transform)
  }
}

/// Parsed marks, so a list of runners doesn't re-parse path data on every render.
enum RunnerMarkShapes {
  private static let cache = Cache()

  static func shapes(for mark: RunnerMark) -> [RunnerMarkShape]? {
    guard mark.width > 0, mark.height > 0 else { return nil }
    if let cached = cache.get(mark) { return cached }
    let box = CGRect(x: mark.minX, y: mark.minY, width: mark.width, height: mark.height)
    var shapes: [RunnerMarkShape] = []
    for p in mark.paths {
      guard let path = SVGPathData.path(p.d) else { return nil }
      shapes.append(RunnerMarkShape(path: path, box: box, evenOdd: p.evenOdd))
    }
    guard !shapes.isEmpty else { return nil }
    cache.set(mark, shapes)
    return shapes
  }

  private final class Cache: @unchecked Sendable {
    private let lock = NSLock()
    private var entries: [RunnerMark: [RunnerMarkShape]] = [:]

    func get(_ mark: RunnerMark) -> [RunnerMarkShape]? { lock.withLock { entries[mark] } }
    func set(_ mark: RunnerMark, _ shapes: [RunnerMarkShape]) { lock.withLock { entries[mark] = shapes } }
  }
}

extension RunnerIcon {
  /// The mark as a template image, for native menus and pickers that only
  /// take an `Image`; it tints like an SF Symbol.
  @MainActor public static func image(_ mark: RunnerMark?, size: CGFloat = 14) -> Image {
    guard let mark else { return Image(systemName: "terminal") }
    if let cached = images[ImageKey(mark: mark, size: size)] { return cached }
    let renderer = ImageRenderer(content: RunnerIcon(mark, size: size).foregroundStyle(.black))
    renderer.scale = 3
    guard let cgImage = renderer.cgImage else { return Image(systemName: "terminal") }
    #if os(macOS)
      let native = NSImage(cgImage: cgImage, size: NSSize(width: size, height: size))
      native.isTemplate = true
      let image = Image(nsImage: native)
    #else
      let image = Image(uiImage: UIImage(cgImage: cgImage, scale: 3, orientation: .up).withRenderingMode(.alwaysTemplate))
    #endif
    images[ImageKey(mark: mark, size: size)] = image
    return image
  }

  @MainActor public static func image(_ icon: ArgusProtocol.RunnerIcon?, size: CGFloat = 14) -> Image {
    image(icon.map(RunnerMark.init), size: size)
  }

  private struct ImageKey: Hashable {
    let mark: RunnerMark
    let size: CGFloat
  }

  @MainActor private static var images: [ImageKey: Image] = [:]
}

extension PickerSheet where Value == String {
  /// The phone's runner picker: Default, then each runner with its mark; "" picks Default.
  @MainActor public static func runners(
    _ runners: [RemoteRunner], selected: String?, onPick: @escaping (String) -> Void
  ) -> PickerSheet {
    PickerSheet(
      title: "Runner",
      options: [.init(value: "", label: "Default", hint: "Use the computer's default")]
        + runners.map {
          .init(
            value: $0.id, label: $0.displayName, hint: $0.pickerHint, disabled: !$0.isAvailable,
            image: RunnerIcon.image($0.icon))
        },
      selected: [selected ?? ""], onPick: onPick)
  }
}
