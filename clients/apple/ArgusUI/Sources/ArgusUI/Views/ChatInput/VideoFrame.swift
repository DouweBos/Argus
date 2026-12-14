import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// One frame grabbed from a video, to annotate and send with the time it was taken at.
public enum VideoFrame {
  /// "recording.mp4 @ 0:07.3": what the agent is told the frame is.
  public static func label(name: String, seconds: Double) -> String {
    "\(name) @ \(timestamp(seconds))"
  }

  /// `m:ss.t`, or `h:mm:ss.t` past an hour; tenths are cut, not rounded, so the time is never past the frame.
  public static func timestamp(_ seconds: Double) -> String {
    let tenths = Int((max(seconds, 0) * 10 + 1e-6).rounded(.down))
    let hours = tenths / 36_000
    let minutes = tenths / 600 % 60
    let secs = String(format: "%02d.%d", tenths / 10 % 60, tenths % 10)
    return hours > 0 ? String(format: "%d:%02d:", hours, minutes) + secs : "\(minutes):\(secs)"
  }

  /// The frame on screen at `time`, with no tolerance either side, and the time it actually shows.
  public static func capture(url: URL, at time: CMTime) async throws -> (image: CGImage, time: CMTime) {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    let (image, actual) = try await generator.image(at: time)
    return (image, actual)
  }

  /// The frame as a composer attachment, labelled with the video's name and the frame's time.
  public static func pending(url: URL, name: String, at time: CMTime) async throws -> PendingImage {
    let (image, actual) = try await capture(url: url, at: time)
    guard let data = jpeg(image), var pending = ImageAttachments.pending(data: data, type: .jpeg) else {
      throw CocoaError(.fileReadCorruptFile)
    }
    pending.source = label(name: name, seconds: actual.seconds.isFinite ? actual.seconds : time.seconds)
    return pending
  }

  /// A video frame is already lossy; JPEG keeps a phone-sized frame small.
  private static func jpeg(_ image: CGImage) -> Data? {
    let out = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    CGImageDestinationAddImage(
      destination, image, [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary)
    return CGImageDestinationFinalize(destination) ? out as Data : nil
  }
}
