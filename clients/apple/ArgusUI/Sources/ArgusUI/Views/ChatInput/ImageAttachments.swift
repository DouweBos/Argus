import ArgusKit
import Foundation
import ImageIO
import UniformTypeIdentifiers

#if canImport(UIKit)
  import UIKit
#else
  import AppKit
#endif

/// An image waiting to go out with the next message.
public struct PendingImage: Identifiable {
  public let id = UUID()
  public var preview: PlatformImage
  public var attachment: RemoteImageAttachment
  /// Pins and boxes drawn in on send; `attachment` stays the original so they can be edited.
  public var marks: [ImageMark] = []
  /// Where a grabbed video frame came from, e.g. `recording.mp4 @ 0:07.3`; nil for any other image.
  public var source: String?

  public init(
    preview: PlatformImage, attachment: RemoteImageAttachment, marks: [ImageMark] = [], source: String? = nil
  ) {
    self.preview = preview
    self.attachment = attachment
    self.marks = marks
    self.source = source
  }
}

/// Turns pasted, dropped and picked images into the `{data, media_type}`
/// attachment every client sends. The bytes go out as they are, as on the
/// desktop; formats the API can't read are re-encoded as PNG.
public enum ImageAttachments {
  /// What the attach dialog offers, and what passes through untouched.
  public static let acceptedTypes: [UTType] = [.png, .jpeg, .gif, .webP]

  public static func isImage(_ url: URL) -> Bool {
    (UTType(filenameExtension: url.pathExtension)?.conforms(to: .image)) ?? false
  }

  public static func pending(fromFile url: URL) -> PendingImage? {
    guard let data = try? Data(contentsOf: url) else { return nil }
    return pending(data: data, type: UTType(filenameExtension: url.pathExtension))
  }

  public static func pending(data: Data, type: UTType?) -> PendingImage? {
    guard let image = PlatformImage(data: data) else { return nil }
    if let type, let accepted = acceptedTypes.first(where: { type.conforms(to: $0) }),
      let mime = accepted.preferredMIMEType
    {
      return PendingImage(
        preview: image,
        attachment: RemoteImageAttachment(data: data.base64EncodedString(), mediaType: mime))
    }
    guard let png = pngData(image) else { return nil }
    return PendingImage(
      preview: image,
      attachment: RemoteImageAttachment(data: png.base64EncodedString(), mediaType: "image/png"))
  }

  /// Bytes from a source that doesn't name their format (the photo library), typed by sniffing.
  public static func pending(data: Data) -> PendingImage? {
    let type = CGImageSourceCreateWithData(data as CFData, nil)
      .flatMap(CGImageSourceGetType)
      .flatMap { UTType($0 as String) }
    return pending(data: data, type: type)
  }

  /// A camera frame has no source bytes; JPEG keeps a full-size photo under the gateway's frame limit.
  public static func pending(photo: PlatformImage) -> PendingImage? {
    photo.jpegData(quality: 0.8).flatMap { pending(data: $0, type: .jpeg) }
  }

  /// A pasted image with no source bytes, as lossless PNG.
  public static func pending(image: PlatformImage) -> PendingImage? {
    pngData(image).flatMap { pending(data: $0, type: .png) }
  }

  /// A saved draft's image back in the composer, as it was attached.
  public static func pending(restoring attachment: RemoteImageAttachment) -> PendingImage? {
    guard let data = Data(base64Encoded: attachment.data), let image = PlatformImage(data: data) else { return nil }
    return PendingImage(preview: image, attachment: attachment)
  }

  private static func pngData(_ image: PlatformImage) -> Data? {
    #if canImport(UIKit)
      image.pngData()
    #else
      image.tiffRepresentation
        .flatMap(NSBitmapImageRep.init(data:))?
        .representation(using: .png, properties: [:])
    #endif
  }
}
