import ArgusKit
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// A numbered pin or box drawn on an attached image, with a note for the agent.
/// Coordinates are fractions of the image (0…1, top-left origin) so they survive any preview size.
public struct ImageMark: Identifiable, Hashable, Sendable, Codable {
  public enum Kind: String, Sendable, Codable {
    case pin
    case box
  }

  public var id: UUID
  public var kind: Kind
  public var x: Double
  public var y: Double
  /// Zero for a pin.
  public var width: Double
  public var height: Double
  public var note: String

  public init(
    id: UUID = UUID(), kind: Kind, x: Double, y: Double, width: Double = 0, height: Double = 0, note: String = ""
  ) {
    self.id = id
    self.kind = kind
    self.x = x
    self.y = y
    self.width = width
    self.height = height
    self.note = note
  }

  var trimmedNote: String { note.trimmingCharacters(in: .whitespacesAndNewlines) }
}

/// Flattening marks into an image and listing their notes for the agent.
public enum ImageMarks {
  /// The draft file the composer keeps its images' marks in, one list per image, in order.
  static let draftKind = "image-marks"
  /// The draft file the composer keeps its video frames' labels in, one per image, in order.
  static let sourcesDraftKind = "image-sources"

  /// Pins and boxes in one colour that stands out on most screenshots, the same in both themes.
  static let rgb: (red: CGFloat, green: CGFloat, blue: CGFloat) = (1, 0.176, 0.333)

  /// The numbered list that goes out after the message; `index` is the image's place among the attachments,
  /// `source` the video and time a grabbed frame came from.
  static func notes(_ marks: [ImageMark], index: Int, source: String? = nil) -> String {
    let lines = marks.enumerated().map { offset, mark in
      let kind = mark.kind == .pin ? "Pin" : "Box"
      return mark.trimmedNote.isEmpty ? "\(offset + 1). \(kind)" : "\(offset + 1). \(kind): \(mark.trimmedNote)"
    }
    let frame = source.map { ", a frame of \($0)" } ?? ""
    guard !marks.isEmpty else { return "[Image \(index) is a frame of \(source ?? "a video")]" }
    return (["[Annotated image \(index)\(frame): the numbers below are drawn on it]"] + lines).joined(separator: "\n")
  }

  /// The attachment with its marks drawn in; a JPEG stays a JPEG so a photo stays under the frame limit.
  static func flatten(_ attachment: RemoteImageAttachment, marks: [ImageMark]) -> RemoteImageAttachment? {
    guard !marks.isEmpty else { return attachment }
    guard let data = Data(base64Encoded: attachment.data),
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
      let drawn = draw(marks, on: image)
    else { return nil }
    let jpeg = attachment.mediaType == "image/jpeg"
    let out = NSMutableData()
    guard
      let destination = CGImageDestinationCreateWithData(
        out, (jpeg ? UTType.jpeg : UTType.png).identifier as CFString, 1, nil)
    else { return nil }
    let options = jpeg ? [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary : nil
    CGImageDestinationAddImage(destination, drawn, options)
    guard CGImageDestinationFinalize(destination) else { return nil }
    return RemoteImageAttachment(
      data: (out as Data).base64EncodedString(), mediaType: jpeg ? "image/jpeg" : "image/png")
  }

  static func draw(_ marks: [ImageMark], on image: CGImage) -> CGImage? {
    let width = image.width
    let height = image.height
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    let size = CGSize(width: width, height: height)
    context.draw(image, in: CGRect(origin: .zero, size: size))
    let metrics = Metrics(imageSize: size)
    let color = CGColor(srgbRed: rgb.red, green: rgb.green, blue: rgb.blue, alpha: 1)
    for (offset, mark) in marks.enumerated() {
      // Marks are top-left; the context is bottom-left.
      let top = size.height - mark.y * size.height
      switch mark.kind {
      case .box:
        let rect = CGRect(
          x: mark.x * size.width, y: top - mark.height * size.height,
          width: mark.width * size.width, height: mark.height * size.height)
        context.setStrokeColor(color)
        context.setLineWidth(metrics.line)
        context.stroke(rect.insetBy(dx: metrics.line / 2, dy: metrics.line / 2))
        badge(offset + 1, center: CGPoint(x: rect.minX, y: rect.maxY), metrics: metrics, color: color, in: context)
      case .pin:
        badge(offset + 1, center: CGPoint(x: mark.x * size.width, y: top), metrics: metrics, color: color, in: context)
      }
    }
    return context.makeImage()
  }

  /// Sizes that scale with the image, so a mark reads the same on a phone capture and a 5K screenshot.
  struct Metrics {
    let radius: CGFloat
    let line: CGFloat

    init(imageSize: CGSize) {
      let side = min(imageSize.width, imageSize.height)
      radius = max(10, side * 0.022)
      line = max(2, side * 0.004)
    }
  }

  private static func badge(_ number: Int, center: CGPoint, metrics: Metrics, color: CGColor, in context: CGContext) {
    let circle = CGRect(
      x: center.x - metrics.radius, y: center.y - metrics.radius, width: metrics.radius * 2,
      height: metrics.radius * 2)
    context.setFillColor(color)
    context.fillEllipse(in: circle)
    context.setStrokeColor(CGColor(gray: 1, alpha: 1))
    context.setLineWidth(max(1.5, metrics.radius * 0.14))
    context.strokeEllipse(in: circle)
    let font = CTFontCreateUIFontForLanguage(.emphasizedSystem, metrics.radius * 1.1, nil)
      ?? CTFontCreateWithName("Helvetica-Bold" as CFString, metrics.radius * 1.1, nil)
    let text = NSAttributedString(
      string: "\(number)",
      attributes: [
        NSAttributedString.Key(kCTFontAttributeName as String): font,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: 1, alpha: 1),
      ])
    let line = CTLineCreateWithAttributedString(text)
    let bounds = CTLineGetBoundsWithOptions(line, .useOpticalBounds)
    context.textMatrix = .identity
    context.textPosition = CGPoint(x: center.x - bounds.midX, y: center.y - bounds.midY)
    CTLineDraw(line, context)
  }
}
