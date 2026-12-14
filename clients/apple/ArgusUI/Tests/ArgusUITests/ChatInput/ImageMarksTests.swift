import ArgusKit
import CoreGraphics
import Foundation
import ImageIO
import Testing

@testable import ArgusUI

@Suite("ImageMarks")
struct ImageMarksTests {
  @Test("notes number every mark, and name the image by its place among the attachments")
  func notes() {
    let text = ImageMarks.notes(
      [
        ImageMark(kind: .box, x: 0, y: 0, width: 0.5, height: 0.5, note: " wrong color "),
        ImageMark(kind: .pin, x: 1, y: 1),
        ImageMark(kind: .arrow, x: 0, y: 0, width: 0.2, height: 0.2, note: "this one"),
      ],
      index: 3)
    #expect(
      text == "[Annotated image 3: the numbers below are drawn on it]\n1. Box: wrong color\n2. Pin\n3. Arrow: this one")
  }

  @Test("a pin is drawn where it was dropped; a JPEG stays a JPEG")
  func flatten() throws {
    let white = try #require(Self.image(width: 200, height: 100, jpeg: true))
    let flattened = try #require(ImageMarks.flatten(white, edits: ImageEdits(marks: [ImageMark(kind: .pin, x: 0.25, y: 0.5)])))
    #expect(flattened.mediaType == "image/jpeg")
    let image = try #require(Self.decode(flattened))
    #expect(image.width == 200 && image.height == 100)
    // Off-centre, clear of the white digit; well away from it the image is untouched.
    let pin = Self.pixel(image, x: 50 + 7, y: 50)
    #expect(pin.red > 200 && pin.green < 120)
    let clear = Self.pixel(image, x: 180, y: 90)
    #expect(clear.red > 240 && clear.green > 240)
  }

  @Test("a box's outline is drawn and its inside left alone")
  func box() throws {
    let white = try #require(Self.image(width: 100, height: 100, jpeg: false))
    let flattened = try #require(
      ImageMarks.flatten(white, edits: ImageEdits(marks: [ImageMark(kind: .box, x: 0.4, y: 0.4, width: 0.5, height: 0.5)])))
    #expect(flattened.mediaType == "image/png")
    let image = try #require(Self.decode(flattened))
    let edge = Self.pixel(image, x: 90 - 1, y: 70)
    #expect(edge.red > 200 && edge.green < 120)
    let inside = Self.pixel(image, x: 70, y: 70)
    #expect(inside.green > 240)
  }

  @Test("no marks sends the original untouched")
  func untouched() throws {
    let white = try #require(Self.image(width: 10, height: 10, jpeg: false))
    #expect(ImageMarks.flatten(white, edits: ImageEdits()) == white)
  }

  static func image(width: Int, height: Int, jpeg: Bool) -> RemoteImageAttachment? {
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    guard let image = context.makeImage() else { return nil }
    let out = NSMutableData()
    let type = (jpeg ? "public.jpeg" : "public.png") as CFString
    guard let destination = CGImageDestinationCreateWithData(out, type, 1, nil) else { return nil }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { return nil }
    return RemoteImageAttachment(
      data: (out as Data).base64EncodedString(), mediaType: jpeg ? "image/jpeg" : "image/png")
  }

  static func decode(_ attachment: RemoteImageAttachment) -> CGImage? {
    Data(base64Encoded: attachment.data)
      .flatMap { CGImageSourceCreateWithData($0 as CFData, nil) }
      .flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) }
  }

  /// RGB at a top-left-origin point.
  static func pixel(_ image: CGImage, x: Int, y: Int) -> (red: Int, green: Int, blue: Int) {
    var bytes = [UInt8](repeating: 0, count: 4)
    let context = CGContext(
      data: &bytes, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    context?.draw(image, in: CGRect(x: -x, y: y - image.height + 1, width: image.width, height: image.height))
    return (Int(bytes[0]), Int(bytes[1]), Int(bytes[2]))
  }
}
