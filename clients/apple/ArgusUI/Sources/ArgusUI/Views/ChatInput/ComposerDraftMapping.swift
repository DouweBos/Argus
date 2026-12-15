import ArgusCore
import ArgusKit
import CoreGraphics
import Foundation

#if canImport(UIKit)
  import UIKit
#endif

/// The composer's own draft types to and from the shared draft's wire shapes; lossless both ways.
typealias WireDraftImage = ArgusProtocol.ComposerDraftImage
typealias WireDraftEdits = ArgusProtocol.ComposerDraftImageEdits
typealias WireDraftElement = ArgusProtocol.ComposerDraftElement

extension UUID {
  /// Wire ids are lower-case UUID strings.
  var draftId: String { uuidString.lowercased() }
}

extension ArgusProtocol.ComposerDraftClient {
  /// Which app this is, by idiom.
  @MainActor static var current: Self {
    #if os(macOS)
      .mac
    #else
      UIDevice.current.userInterfaceIdiom == .pad ? .ipad : .ios
    #endif
  }
}

extension ImageEdits {
  init(wire: WireDraftEdits) {
    self.init(
      rotation: wire.rotation, crop: wire.crop.map(CGRect.init(wire:)),
      marks: wire.marks.map(ImageMark.init(wire:)),
      strokes: wire.strokes.map {
        ImageStroke(id: UUID(uuidString: $0.id) ?? UUID(), points: $0.points.map { CGPoint(x: $0.x, y: $0.y) })
      },
      redactions: wire.redactions.map(CGRect.init(wire:)))
  }

  var wire: WireDraftEdits {
    WireDraftEdits(
      rotation: rotation, crop: crop?.wire, marks: marks.map(\.wire),
      strokes: strokes.map {
        .init(id: $0.id.draftId, points: $0.points.map { .init(x: Double($0.x), y: Double($0.y)) })
      },
      redactions: redactions.map(\.wire))
  }
}

extension ImageMark {
  init(wire: ArgusProtocol.ComposerDraftMark) {
    self.init(
      id: UUID(uuidString: wire.id) ?? UUID(), kind: Kind(rawValue: wire.kind.rawValue) ?? .pin, x: wire.x, y: wire.y,
      width: wire.width, height: wire.height, note: wire.note)
  }

  var wire: ArgusProtocol.ComposerDraftMark {
    .init(
      id: id.draftId, kind: .init(rawValue: kind.rawValue), x: x, y: y, width: width, height: height, note: note)
  }
}

extension CGRect {
  init(wire: ArgusProtocol.ComposerDraftRect) {
    self.init(x: wire.x, y: wire.y, width: wire.width, height: wire.height)
  }

  /// The stored origin and size, not the standardized rect, so a round trip keeps them.
  var wire: ArgusProtocol.ComposerDraftRect {
    .init(x: Double(origin.x), y: Double(origin.y), width: Double(size.width), height: Double(size.height))
  }
}

extension PickedElement {
  /// Nil for an id that isn't a UUID, which no client writes.
  init?(wire: WireDraftElement) {
    guard let id = UUID(uuidString: wire.id), let source = Source(rawValue: wire.source.rawValue) else { return nil }
    self.init(
      id: id, source: source, title: wire.title, context: wire.context,
      crop: wire.crop.map { RemoteImageAttachment(data: $0.data, mediaType: $0.mediaType) }, note: wire.note ?? "")
  }

  var wire: WireDraftElement {
    WireDraftElement(
      id: id.draftId, source: .init(rawValue: source.rawValue), title: title, context: context,
      crop: crop.map { .init(data: $0.data, mediaType: $0.mediaType) }, note: note)
  }
}

extension PendingImage {
  /// Nil when the bytes don't decode, or the id isn't a UUID.
  init?(wire: WireDraftImage) {
    guard let id = UUID(uuidString: wire.id),
      var image = ImageAttachments.pending(
        restoring: RemoteImageAttachment(data: wire.data, mediaType: wire.mediaType))
    else { return nil }
    image.id = id
    image.edits = wire.edits.map(ImageEdits.init(wire:)) ?? ImageEdits()
    image.source = wire.source
    self = image
  }

  var wire: WireDraftImage {
    WireDraftImage(
      id: id.draftId, data: attachment.data, mediaType: attachment.mediaType, edits: edits.isEmpty ? nil : edits.wire,
      source: source)
  }

  var draftId: String { id.draftId }
}
