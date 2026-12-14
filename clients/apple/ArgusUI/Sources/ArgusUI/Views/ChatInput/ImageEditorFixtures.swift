#if DEBUG
  import CoreGraphics
  import Foundation
  import ImageIO
  import UniformTypeIdentifiers

  /// The image editor's gallery fixtures, shared by the Mac and iOS stories.
  public enum ImageEditorFixtures {
    /// A made-up app screen standing in for a pasted screenshot, with every kind of edit on it.
    public static func edited(_ edits: ImageEdits = everything, source: String? = nil) -> PendingImage? {
      guard var image = screenshot() else { return nil }
      image.edits = edits
      image.source = source
      return image
    }

    public static let everything = ImageEdits(
      marks: [
        ImageMark(kind: .pin, x: 0.18, y: 0.09, note: "The title wraps on small windows"),
        ImageMark(kind: .box, x: 0.06, y: 0.3, width: 0.56, height: 0.26, note: "Cards need more space between them"),
        ImageMark(kind: .arrow, x: 0.55, y: 0.85, width: 0.13, height: -0.04, note: "This button should be primary"),
      ],
      strokes: [
        ImageStroke(points: (0...24).map { step in
          let t = Double(step) / 24
          return CGPoint(x: 0.7 + t * 0.22, y: 0.45 + sin(t * .pi * 3) * 0.03)
        })
      ],
      redactions: [CGRect(x: 0.66, y: 0.04, width: 0.28, height: 0.08)])

    /// Cut to the cards, the one mark inside kept.
    public static var cropped: ImageEdits {
      var edits = everything
      edits.crop = CGRect(x: 0.03, y: 0.25, width: 0.62, height: 0.4)
      edits.marks = [everything.marks[1]]
      return edits
    }

    /// A crop that leaves the pin and the arrow outside: the footer warns.
    public static var cutMarks: ImageEdits {
      var edits = everything
      edits.crop = CGRect(x: 0.03, y: 0.25, width: 0.62, height: 0.4)
      return edits
    }

    public static func screenshot() -> PendingImage? {
      let width = 1200
      let height = 800
      guard
        let context = CGContext(
          data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
          space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
      else { return nil }
      // Top-left origin, as the layout is written.
      context.translateBy(x: 0, y: CGFloat(height))
      context.scaleBy(x: 1, y: -1)
      let fill = { (rect: CGRect, radius: CGFloat, color: CGColor) in
        context.setFillColor(color)
        context.addPath(CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil))
        context.fillPath()
      }
      let indigo = CGColor(srgbRed: 0.35, green: 0.34, blue: 0.84, alpha: 1)
      fill(CGRect(x: 0, y: 0, width: width, height: height), 0, CGColor(gray: 0.96, alpha: 1))
      fill(CGRect(x: 0, y: 0, width: width, height: 120), 0, CGColor(gray: 1, alpha: 1))
      fill(CGRect(x: 60, y: 40, width: 320, height: 40), 8, indigo)
      fill(CGRect(x: 820, y: 40, width: 300, height: 40), 8, CGColor(gray: 0.85, alpha: 1))
      for index in 0..<3 {
        let x = CGFloat(80 + index * 230)
        fill(CGRect(x: x, y: 250, width: 210, height: 190), 14, CGColor(gray: 1, alpha: 1))
        fill(CGRect(x: x + 20, y: 270, width: 170, height: 90), 8, CGColor(srgbRed: 0.19, green: 0.69, blue: 0.78, alpha: 0.5))
      }
      fill(CGRect(x: 840, y: 640, width: 280, height: 80), 40, indigo)
      guard let image = context.makeImage() else { return nil }
      let out = NSMutableData()
      guard let destination = CGImageDestinationCreateWithData(out, UTType.png.identifier as CFString, 1, nil)
      else { return nil }
      CGImageDestinationAddImage(destination, image, nil)
      guard CGImageDestinationFinalize(destination) else { return nil }
      return ImageAttachments.pending(data: out as Data, type: .png)
    }
  }
#endif
