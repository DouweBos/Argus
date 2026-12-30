import AVFoundation
import ArgusCore
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// An attached video's chip picture: its first frame, square-cropped, and how long it runs.
public struct VideoPreview: Sendable, Equatable {
  /// JPEG, square.
  public let frame: Data
  public let duration: Double

  public init(frame: Data, duration: Double) {
    self.frame = frame
    self.duration = duration
  }

  public static func isVideo(_ name: String) -> Bool { ViewerFile.Kind.of(path: name) == .video }

  /// "0:07", "1:23", "1:02:03".
  public static func durationLabel(_ seconds: Double) -> String {
    let total = Int(max(seconds.isFinite ? seconds : 0, 0).rounded())
    let hours = total / 3600
    let minutes = total / 60 % 60
    let secs = total % 60
    return hours > 0
      ? String(format: "%d:%02d:%02d", hours, minutes, secs) : String(format: "%d:%02d", minutes, secs)
  }

  /// Nil when no frame can be read: the chip falls back to the file chip's video icon.
  public static func read(from source: AttachmentSource, name: String) async -> VideoPreview? {
    let url: URL
    var temporary: URL?
    switch source {
    case .file(let file): url = file
    case .bytes(let data):
      let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        .appendingPathExtension((name as NSString).pathExtension)
      guard (try? data.write(to: file)) != nil else { return nil }
      url = file
      temporary = file
    }
    defer { if let temporary { try? FileManager.default.removeItem(at: temporary) } }
    let asset = AVURLAsset(url: url)
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 384, height: 384)
    guard let (image, _) = try? await generator.image(at: .zero), let square = squared(image),
      let frame = jpeg(square)
    else { return nil }
    let duration = (try? await asset.load(.duration).seconds) ?? 0
    return VideoPreview(frame: frame, duration: duration.isFinite ? duration : 0)
  }

  /// A drawn frame for gallery stories: a dusk gradient with a bright band, as a screen recording might open.
  public static func fixture(duration: Double) -> VideoPreview {
    let side = 192
    let space = CGColorSpaceCreateDeviceRGB()
    guard
      let context = CGContext(
        data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0, space: space,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
      let gradient = CGGradient(
        colorsSpace: space,
        colors: [CGColor(red: 0.16, green: 0.2, blue: 0.45, alpha: 1), CGColor(red: 0.85, green: 0.45, blue: 0.3, alpha: 1)]
          as CFArray, locations: [0, 1])
    else { return VideoPreview(frame: Data(), duration: duration) }
    context.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: side, y: side), options: [])
    context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.85))
    context.fill(CGRect(x: 24, y: 120, width: 144, height: 18))
    context.fill(CGRect(x: 24, y: 92, width: 96, height: 12))
    let frame = context.makeImage().flatMap(jpeg) ?? Data()
    return VideoPreview(frame: frame, duration: duration)
  }

  static func squared(_ image: CGImage) -> CGImage? {
    let side = min(image.width, image.height)
    guard side > 0 else { return nil }
    return image.cropping(
      to: CGRect(x: (image.width - side) / 2, y: (image.height - side) / 2, width: side, height: side))
  }

  private static func jpeg(_ image: CGImage) -> Data? {
    let out = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
    return CGImageDestinationFinalize(destination) ? out as Data : nil
  }
}
