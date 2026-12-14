import ArgusKit
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Applying an image's edits for the agent, and listing its marks' notes.
public enum ImageMarks {
  /// The draft file the composer keeps its images' edits in, one per image, in order; older drafts hold bare marks.
  static let draftKind = "image-marks"
  /// The draft file the composer keeps its video frames' labels in, one per image, in order.
  static let sourcesDraftKind = "image-sources"

  /// One colour that stands out on most screenshots, the same in both themes.
  static let rgb: (red: CGFloat, green: CGFloat, blue: CGFloat) = (1, 0.176, 0.333)

  /// The numbered list that goes out after the message; `index` is the image's place among the attachments,
  /// `source` the video and time a grabbed frame came from.
  static func notes(_ marks: [ImageMark], index: Int, source: String? = nil) -> String {
    let lines = marks.enumerated().map { offset, mark in
      let kind = mark.kind.label
      return mark.trimmedNote.isEmpty ? "\(offset + 1). \(kind)" : "\(offset + 1). \(kind): \(mark.trimmedNote)"
    }
    let frame = source.map { ", a frame of \($0)" } ?? ""
    guard !marks.isEmpty else { return "[Image \(index) is a frame of \(source ?? "a video")]" }
    return (["[Annotated image \(index)\(frame): the numbers below are drawn on it]"] + lines).joined(separator: "\n")
  }

  /// The attachment with its edits applied, at full resolution; a JPEG stays a JPEG so a photo stays under the
  /// frame limit. Nil when it can't be redrawn: with a redaction, the original must then not go out instead.
  static func flatten(_ attachment: RemoteImageAttachment, edits: ImageEdits) -> RemoteImageAttachment? {
    guard !edits.isEmpty else { return attachment }
    guard let data = Data(base64Encoded: attachment.data), let image = decode(data),
      let drawn = render(edits, on: image)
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

  /// The image upright as it shows (EXIF orientation applied), at most `maxSide` pixels on its long side.
  static func decode(_ data: Data, maxSide: Int? = nil) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
    let width = properties?[kCGImagePropertyPixelWidth] as? Int ?? 0
    let height = properties?[kCGImagePropertyPixelHeight] as? Int ?? 0
    let full = max(width, height)
    let orientation = properties?[kCGImagePropertyOrientation] as? Int ?? 1
    // Upright and full size already: no need to redraw.
    if orientation == 1, maxSide.map({ $0 >= full }) ?? true {
      return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: min(maxSide ?? full, full),
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
  }

  /// The upright image's size in pixels, read from its header.
  static func pixelSize(_ data: Data) -> CGSize? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int
    else { return nil }
    // Orientations 5…8 are a quarter turn.
    let turned = (properties[kCGImagePropertyOrientation] as? Int ?? 1) >= 5
    return turned ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
  }

  /// Rotate, redact, crop, then draw strokes and marks (with `marks` false, strokes only).
  static func render(_ edits: ImageEdits, on image: CGImage, marks drawsMarks: Bool = true) -> CGImage? {
    guard let rotated = rotate(image, by: edits.rotation) else { return nil }
    let full = CGSize(width: rotated.width, height: rotated.height)
    let pixels = pixelRect(edits.region, in: full)
    guard let context = context(width: Int(pixels.width), height: Int(pixels.height)) else { return nil }
    let size = pixels.size
    // The crop's top-left lands on the context's top-left; the context is bottom-left.
    context.draw(rotated, in: CGRect(x: -pixels.minX, y: pixels.maxY - full.height, width: full.width, height: full.height))
    let point = { (fraction: CGPoint) -> CGPoint in
      CGPoint(x: fraction.x * full.width - pixels.minX, y: pixels.maxY - fraction.y * full.height)
    }
    context.setFillColor(CGColor(gray: 0, alpha: 1))
    for redaction in edits.redactions {
      let rect = CGRect(
        origin: point(CGPoint(x: redaction.minX, y: redaction.maxY)),
        size: CGSize(width: redaction.width * full.width, height: redaction.height * full.height))
      // Outward to whole pixels, so no edge pixel is left half painted.
      context.fill(rect.integral)
    }
    let metrics = Metrics(imageSize: size)
    let color = CGColor(srgbRed: rgb.red, green: rgb.green, blue: rgb.blue, alpha: 1)
    context.setStrokeColor(color)
    context.setLineWidth(metrics.line)
    context.setLineCap(.round)
    context.setLineJoin(.round)
    for stroke in edits.strokes where stroke.points.count > 1 {
      context.addLines(between: stroke.points.map(point))
      context.strokePath()
    }
    if drawsMarks {
      for (offset, mark) in edits.visibleMarks.enumerated() {
        draw(mark, number: offset + 1, point: point, scale: full, metrics: metrics, color: color, in: context)
      }
    }
    return context.makeImage()
  }

  private static func draw(
    _ mark: ImageMark, number: Int, point: (CGPoint) -> CGPoint, scale: CGSize, metrics: Metrics, color: CGColor,
    in context: CGContext
  ) {
    let tail = point(CGPoint(x: mark.x, y: mark.y))
    context.setStrokeColor(color)
    context.setLineWidth(metrics.line)
    switch mark.kind {
    case .box:
      let corner = point(CGPoint(x: mark.x + mark.width, y: mark.y + mark.height))
      let rect = CGRect(x: tail.x, y: tail.y, width: corner.x - tail.x, height: corner.y - tail.y).standardized
      context.stroke(rect.insetBy(dx: metrics.line / 2, dy: metrics.line / 2))
      badge(number, center: CGPoint(x: rect.minX, y: rect.maxY), metrics: metrics, color: color, in: context)
    case .pin:
      badge(number, center: tail, metrics: metrics, color: color, in: context)
    case .arrow:
      let head = point(CGPoint(x: mark.x + mark.width, y: mark.y + mark.height))
      let wing = ArrowGeometry.wings(tail: tail, head: head, length: metrics.arrowHead)
      context.move(to: tail)
      context.addLine(to: wing.base)
      context.strokePath()
      context.setFillColor(color)
      context.move(to: head)
      context.addLine(to: wing.left)
      context.addLine(to: wing.right)
      context.closePath()
      context.fillPath()
      badge(number, center: tail, metrics: metrics, color: color, in: context)
    }
  }

  // MARK: Pixels

  /// Quarter turns counter-clockwise.
  static func rotate(_ image: CGImage, by degrees: Int) -> CGImage? {
    let turns = ((degrees / 90) % 4 + 4) % 4
    guard turns != 0 else { return image }
    let width = turns % 2 == 0 ? image.width : image.height
    let height = turns % 2 == 0 ? image.height : image.width
    guard let context = context(width: width, height: height) else { return nil }
    context.translateBy(x: CGFloat(width) / 2, y: CGFloat(height) / 2)
    // Positive turns counter-clockwise in a bottom-left context.
    context.rotate(by: CGFloat(turns) * .pi / 2)
    context.draw(
      image,
      in: CGRect(
        x: -CGFloat(image.width) / 2, y: -CGFloat(image.height) / 2, width: CGFloat(image.width),
        height: CGFloat(image.height)))
    return context.makeImage()
  }

  /// A fraction rect as whole pixels (top-left origin), at least one pixel a side.
  static func pixelRect(_ rect: CGRect, in size: CGSize) -> CGRect {
    let minX = max(0, (rect.minX * size.width).rounded(.down))
    let minY = max(0, (rect.minY * size.height).rounded(.down))
    let maxX = min(size.width, max(minX + 1, (rect.maxX * size.width).rounded(.up)))
    let maxY = min(size.height, max(minY + 1, (rect.maxY * size.height).rounded(.up)))
    return CGRect(x: minX, y: minY, width: maxX - minX, height: maxY - minY)
  }

  private static func context(width: Int, height: Int) -> CGContext? {
    CGContext(
      data: nil, width: max(width, 1), height: max(height, 1), bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
  }

  /// Sizes that scale with the sent image, so a mark reads the same on a phone capture and a 5K screenshot.
  struct Metrics {
    let radius: CGFloat
    let line: CGFloat

    var arrowHead: CGFloat { radius * 1.3 }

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

/// An arrowhead's corners, shared by the sent image and the editor's canvas.
enum ArrowGeometry {
  /// `base` is where the shaft stops, so a thick line doesn't poke through the tip.
  static func wings(tail: CGPoint, head: CGPoint, length: CGFloat) -> (left: CGPoint, right: CGPoint, base: CGPoint) {
    let dx = head.x - tail.x
    let dy = head.y - tail.y
    let distance = max(hypot(dx, dy), 0.0001)
    let (ux, uy) = (dx / distance, dy / distance)
    let size = min(length, distance)
    let base = CGPoint(x: head.x - ux * size, y: head.y - uy * size)
    let half = size * 0.55
    return (
      CGPoint(x: base.x - uy * half, y: base.y + ux * half), CGPoint(x: base.x + uy * half, y: base.y - ux * half),
      base
    )
  }
}
