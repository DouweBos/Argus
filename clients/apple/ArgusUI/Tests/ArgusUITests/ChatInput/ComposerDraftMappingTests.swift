import ArgusKit
import CoreGraphics
import Foundation
import Testing

@testable import ArgusUI

@Suite("Shared draft mapping")
struct ComposerDraftMappingTests {
  @Test("image edits round-trip through the wire shape, through JSON too, without loss")
  func editsRoundTrip() throws {
    var edits = ImageEditorFixtures.everything
    edits.rotateLeft()
    edits.crop = CGRect(x: 0.1, y: 0.2, width: 0.5, height: 0.4)
    #expect(ImageEdits(wire: edits.wire) == edits)
    let json = try JSONEncoder().encode(edits.wire)
    let decoded = try JSONDecoder().decode(ArgusProtocol.ComposerDraftImageEdits.self, from: json)
    #expect(ImageEdits(wire: decoded) == edits)
    #expect(edits.wire.marks.allSatisfy { $0.id == $0.id.lowercased() })
  }

  @Test("a picked element round-trips, its crop and note included")
  func elementRoundTrip() {
    let element = PickedElement(source: .device, title: "UIButton", context: "[ctx]", crop: .pixel, note: "bigger")
    #expect(PickedElement(wire: element.wire) == element)
    let bare = PickedElement(source: .browser, title: "a", context: "c", crop: nil)
    #expect(PickedElement(wire: bare.wire) == bare)
  }

  @Test("an image keeps its id, edits and source on the wire")
  func imageRoundTrip() throws {
    var image = try #require(ImageAttachments.pending(restoring: .pixel))
    image.edits = ImageEditorFixtures.everything
    image.source = "clip.mp4 @ 0:01.0"
    let back = try #require(PendingImage(wire: image.wire))
    #expect(back.id == image.id)
    #expect(back.edits == image.edits)
    #expect(back.source == image.source)
    #expect(image.wire.id == image.id.uuidString.lowercased())
  }
}
