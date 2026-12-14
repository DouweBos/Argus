import ArgusKit
import CoreGraphics
import Foundation
import ImageIO
import Testing

@testable import ArgusUI

@Suite("ImageEdits")
struct ImageEditsTests {
  @Test("edits apply rotate, redact, crop, then draw: redaction and marks are placed in the uncropped rotated image")
  func flattenOrder() throws {
    // Left half blue, right half white; a quarter turn left puts the white on top.
    let original = try #require(Self.image(width: 200, height: 100) { context in
      context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 1, alpha: 1))
      context.fill(CGRect(x: 0, y: 0, width: 100, height: 100))
    })
    let edits = ImageEdits(
      rotation: 90, crop: CGRect(x: 0, y: 0, width: 1, height: 0.5),
      marks: [ImageMark(kind: .pin, x: 0.75, y: 0.25)],
      redactions: [CGRect(x: 0, y: 0, width: 0.5, height: 0.25)])
    let sent = try #require(ImageMarks.flatten(original, edits: edits))
    let image = try #require(ImageMarksTests.decode(sent))
    #expect(image.width == 100 && image.height == 100)
    let redacted = ImageMarksTests.pixel(image, x: 20, y: 20)
    #expect(redacted.red < 10 && redacted.green < 10 && redacted.blue < 10)
    // No blue: the bottom half the crop cut was the original's left half.
    let kept = ImageMarksTests.pixel(image, x: 20, y: 90)
    #expect(kept.red > 240 && kept.blue > 240)
    // The pin sits halfway down the cropped image, as 0.25 of the uncropped height.
    let pin = ImageMarksTests.pixel(image, x: 75 + 6, y: 50)
    #expect(pin.red > 200 && pin.green < 120)
  }

  @Test("a redaction's pixels are painted black, edge pixels included, and the original never comes back")
  func redaction() throws {
    let original = try #require(Self.image(width: 30, height: 30) { _ in })
    let sent = try #require(
      ImageMarks.flatten(original, edits: ImageEdits(redactions: [CGRect(x: 0.1, y: 0.1, width: 0.5, height: 0.5)])))
    #expect(sent != original)
    let image = try #require(ImageMarksTests.decode(sent))
    for (x, y) in [(3, 3), (17, 17), (10, 10)] {
      #expect(ImageMarksTests.pixel(image, x: x, y: y).red < 10)
    }
    #expect(ImageMarksTests.pixel(image, x: 25, y: 25).red > 240)
  }

  @Test("a crop sends only the pixels inside it")
  func crop() throws {
    let original = try #require(Self.image(width: 400, height: 200) { _ in })
    let sent = try #require(
      ImageMarks.flatten(original, edits: ImageEdits(crop: CGRect(x: 0.25, y: 0.5, width: 0.5, height: 0.25))))
    let image = try #require(ImageMarksTests.decode(sent))
    #expect(image.width == 200 && image.height == 50)
  }

  @Test("a quarter turn left moves every coordinate with the image; four come back to the start")
  func rotation() {
    let start = ImageEdits(
      crop: CGRect(x: 0.1, y: 0.2, width: 0.3, height: 0.4),
      marks: [
        ImageMark(kind: .pin, x: 1, y: 0),
        ImageMark(kind: .box, x: 0.5, y: 0, width: 0.5, height: 0.25),
        ImageMark(kind: .arrow, x: 0, y: 0, width: 1, height: 0.5),
      ],
      strokes: [ImageStroke(points: [CGPoint(x: 0, y: 1)])],
      redactions: [CGRect(x: 0, y: 0, width: 0.5, height: 0.5)])
    var edits = start
    edits.rotateLeft()
    #expect(edits.rotation == 90)
    // The top-right corner turns to the top-left, the bottom-left to the bottom-right.
    #expect(edits.marks[0].x == 0 && edits.marks[0].y == 0)
    #expect(edits.marks[1].x == 0 && edits.marks[1].y == 0 && edits.marks[1].width == 0.25 && edits.marks[1].height == 0.5)
    #expect(edits.marks[2].x == 0 && edits.marks[2].y == 1 && edits.marks[2].width == 0.5 && edits.marks[2].height == -1)
    #expect(edits.strokes[0].points == [CGPoint(x: 1, y: 1)])
    #expect(edits.redactions == [CGRect(x: 0, y: 0.5, width: 0.5, height: 0.5)])
    #expect(edits.crop == CGRect(x: 0.2, y: 0.6, width: 0.4, height: 0.3))
    for _ in 0..<3 { edits.rotateLeft() }
    #expect(edits.rotation == 0)
    #expect(edits.crop.map { abs($0.minX - 0.1) < 1e-9 && abs($0.height - 0.4) < 1e-9 } == true)
    #expect(edits.marks.map(\.kind) == start.marks.map(\.kind))
    #expect(abs(edits.marks[2].width - 1) < 1e-9 && abs(edits.marks[2].height - 0.5) < 1e-9)
  }

  @MainActor
  @Test("marks whose number falls outside the crop are warned about and dropped on Done")
  func marksOutsideCrop() {
    let model = ImageEditorModel(
      edits: ImageEdits(
        crop: CGRect(x: 0, y: 0, width: 0.5, height: 0.5),
        marks: [
          ImageMark(kind: .pin, x: 0.25, y: 0.25), ImageMark(kind: .pin, x: 0.75, y: 0.75),
          ImageMark(kind: .box, x: 0.6, y: 0.1, width: 0.1, height: 0.1),
        ]), imageSize: CGSize(width: 100, height: 100))
    #expect(model.warning == "2 marks are outside the crop")
    #expect(model.finished.marks.count == 1)
  }

  @Test("drafts round-trip every edit, and a bare list of marks from before the editor still decodes")
  func draftRoundTrip() throws {
    let edits = ImageEdits(
      rotation: 270, crop: CGRect(x: 0.1, y: 0.1, width: 0.5, height: 0.5),
      marks: [ImageMark(kind: .arrow, x: 0.2, y: 0.2, width: -0.1, height: 0.1, note: "here")],
      strokes: [ImageStroke(points: [CGPoint(x: 0.1, y: 0.2), CGPoint(x: 0.3, y: 0.4)])],
      redactions: [CGRect(x: 0, y: 0, width: 0.2, height: 0.2)])
    let data = try JSONEncoder().encode([edits, ImageEdits()])
    #expect(try JSONDecoder().decode([ImageEdits].self, from: data) == [edits, ImageEdits()])
    let old = [[ImageMark(kind: .box, x: 0, y: 0, width: 0.5, height: 0.5, note: "old")], []]
    let decoded = try JSONDecoder().decode([ImageEdits].self, from: try JSONEncoder().encode(old))
    #expect(decoded == [ImageEdits(marks: old[0]), ImageEdits()])
  }

  // MARK: Editor

  @MainActor
  @Test("a drag shorter than 6 points is a slip, not a mark; a click drops a pin")
  func slips() {
    let model = ImageEditorModel(imageSize: CGSize(width: 1000, height: 1000), tool: .box)
    let scale = CGSize(width: 500, height: 500)
    let start = CGPoint(x: 0.5, y: 0.5)
    for tool in [ImageEditorModel.Tool.box, .arrow, .draw, .redact] {
      model.tool = tool
      model.dragChanged(start: start, current: CGPoint(x: 0.505, y: 0.505), scale: scale, tolerance: .zero)
      model.dragEnded(start: start, end: CGPoint(x: 0.505, y: 0.505), scale: scale)
    }
    #expect(model.edits.isEmpty)
    #expect(!model.canUndo)
    model.tool = .pin
    model.dragEnded(start: start, end: start, scale: scale)
    #expect(model.edits.marks.map(\.kind) == [.pin])
    model.tool = .arrow
    model.dragChanged(start: start, current: CGPoint(x: 0.6, y: 0.5), scale: scale, tolerance: .zero)
    model.dragEnded(start: start, end: CGPoint(x: 0.6, y: 0.5), scale: scale)
    #expect(model.edits.marks.last?.kind == .arrow)
    #expect(model.edits.marks.last.map { abs($0.width - 0.1) < 1e-9 } == true)
  }

  @MainActor
  @Test("a crop under 16 pixels a side snaps back to its last valid size")
  func cropMinimum() {
    let model = ImageEditorModel(imageSize: CGSize(width: 100, height: 100), tool: .crop)
    let scale = CGSize(width: 100, height: 100)
    let tolerance = CGSize(width: 0.05, height: 0.05)
    // Bottom-right corner in to 50%, then on to 10%.
    model.dragChanged(start: CGPoint(x: 1, y: 1), current: CGPoint(x: 0.5, y: 0.5), scale: scale, tolerance: tolerance)
    model.dragChanged(start: CGPoint(x: 1, y: 1), current: CGPoint(x: 0.1, y: 0.1), scale: scale, tolerance: tolerance)
    model.dragEnded(start: CGPoint(x: 1, y: 1), end: CGPoint(x: 0.1, y: 0.1), scale: scale)
    #expect(model.edits.crop == CGRect(x: 0, y: 0, width: 0.5, height: 0.5))
  }

  @MainActor
  @Test("an aspect fits the largest frame of that shape; Original is the whole image again")
  func aspect() throws {
    let model = ImageEditorModel(imageSize: CGSize(width: 200, height: 100), tool: .crop)
    model.setAspect(.square)
    let crop = try #require(model.edits.crop)
    #expect(abs(crop.width * 200 - crop.height * 100) < 1e-6)
    #expect(abs(crop.height - 1) < 1e-9 && abs(crop.midX - 0.5) < 1e-9)
    model.resetCrop()
    model.setAspect(.original)
    #expect(model.edits.crop == nil)
  }

  @MainActor
  @Test("undo and redo step through edits, keeping notes typed since")
  func undoRedo() {
    let model = ImageEditorModel(imageSize: CGSize(width: 100, height: 100))
    let scale = CGSize(width: 100, height: 100)
    model.dragEnded(start: CGPoint(x: 0.2, y: 0.2), end: CGPoint(x: 0.2, y: 0.2), scale: scale)
    model.dragEnded(start: CGPoint(x: 0.4, y: 0.4), end: CGPoint(x: 0.4, y: 0.4), scale: scale)
    model.setNote("first", for: model.edits.marks[0].id)
    model.rotateLeft()
    model.undo()
    #expect(model.edits.rotation == 0)
    model.undo()
    #expect(model.edits.marks.map(\.note) == ["first"])
    model.redo()
    model.redo()
    #expect(model.edits.marks.count == 2 && model.edits.rotation == 90)
    #expect(!model.canRedo)
    model.clearAll()
    #expect(model.edits.isEmpty)
    model.undo()
    #expect(model.edits.marks.count == 2)
  }

  /// A white PNG, with `draw` painting on it in bottom-left coordinates.
  static func image(width: Int, height: Int, draw: (CGContext) -> Void) -> RemoteImageAttachment? {
    guard
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    draw(context)
    guard let image = context.makeImage() else { return nil }
    let out = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(out, "public.png" as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { return nil }
    return RemoteImageAttachment(data: (out as Data).base64EncodedString(), mediaType: "image/png")
  }
}
