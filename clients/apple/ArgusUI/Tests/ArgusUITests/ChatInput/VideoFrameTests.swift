import AVFoundation
import CoreVideo
import Foundation
import Testing

@testable import ArgusUI

@Suite("VideoFrame")
struct VideoFrameTests {
  @Test("the label names the video and the frame's time, tenths cut rather than rounded")
  func label() {
    #expect(VideoFrame.label(name: "recording.mp4", seconds: 7.3) == "recording.mp4 @ 0:07.3")
    #expect(VideoFrame.timestamp(0) == "0:00.0")
    #expect(VideoFrame.timestamp(7.39) == "0:07.3")
    #expect(VideoFrame.timestamp(59.96) == "0:59.9")
    #expect(VideoFrame.timestamp(83.5) == "1:23.5")
    #expect(VideoFrame.timestamp(3725.25) == "1:02:05.2")
    #expect(VideoFrame.timestamp(-1) == "0:00.0")
  }

  @Test("a frame of a video goes out labelled, with or without marks")
  func notes() {
    #expect(ImageMarks.notes([], index: 2, source: "rec.mov @ 0:07.3") == "[Image 2 is a frame of rec.mov @ 0:07.3]")
    #expect(
      ImageMarks.notes([ImageMark(kind: .pin, x: 0, y: 0, note: "glitch")], index: 1, source: "rec.mov @ 0:07.3")
        == "[Annotated image 1, a frame of rec.mov @ 0:07.3: the numbers below are drawn on it]\n1. Pin: glitch")
  }

  @Test("the frame captured is the one showing at the paused time, not a nearby keyframe")
  func captureTiming() async throws {
    let url = try await Self.video(seconds: [Self.red, Self.green, Self.blue])
    defer { try? FileManager.default.removeItem(at: url) }

    let middle = try await VideoFrame.capture(url: url, at: CMTime(seconds: 1.5, preferredTimescale: 600))
    #expect(Self.color(of: middle.image) == Self.green)
    #expect(abs(middle.time.seconds - 1.5) < 0.11)

    let late = try await VideoFrame.capture(url: url, at: CMTime(seconds: 2.7, preferredTimescale: 600))
    #expect(Self.color(of: late.image) == Self.blue)

    let pending = try await VideoFrame.pending(
      url: url, name: "recording.mp4", at: CMTime(seconds: 1.5, preferredTimescale: 600))
    #expect(pending.source == "recording.mp4 @ 0:01.5")
    #expect(pending.attachment.mediaType == "image/jpeg")
  }

  // MARK: Fixture

  typealias RGB = (UInt8, UInt8, UInt8)
  static let red: RGB = (255, 0, 0)
  static let green: RGB = (0, 255, 0)
  static let blue: RGB = (0, 0, 255)

  /// A 64×64 H.264 video at 10 fps, one solid colour per second; one keyframe, so a loose grab lands on red.
  static func video(seconds colors: [RGB]) async throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).mp4")
    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    let input = AVAssetWriterInput(
      mediaType: .video,
      outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 64, AVVideoHeightKey: 64,
        AVVideoCompressionPropertiesKey: [AVVideoMaxKeyFrameIntervalKey: 1000],
      ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: input,
      sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: 64, kCVPixelBufferHeightKey as String: 64,
      ])
    writer.add(input)
    writer.startWriting()
    writer.startSession(atSourceTime: .zero)
    var frame: Int64 = 0
    for color in colors {
      for _ in 0..<10 {
        while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
        let buffer = try #require(pixelBuffer(color, pool: adaptor.pixelBufferPool))
        adaptor.append(buffer, withPresentationTime: CMTime(value: frame, timescale: 10))
        frame += 1
      }
    }
    input.markAsFinished()
    await writer.finishWriting()
    #expect(writer.status == .completed)
    return url
  }

  private static func pixelBuffer(_ color: RGB, pool: CVPixelBufferPool?) -> CVPixelBuffer? {
    var buffer: CVPixelBuffer?
    guard let pool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer) == kCVReturnSuccess, let buffer else {
      return nil
    }
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    let base = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self)
    let row = CVPixelBufferGetBytesPerRow(buffer)
    for y in 0..<64 {
      for x in 0..<64 {
        let pixel = base + y * row + x * 4
        pixel[0] = color.2
        pixel[1] = color.1
        pixel[2] = color.0
        pixel[3] = 255
      }
    }
    return buffer
  }

  /// The centre pixel, snapped to the nearest primary: compression shifts the exact values.
  private static func color(of image: CGImage) -> RGB? {
    var pixel = [UInt8](repeating: 0, count: 4)
    guard
      let context = CGContext(
        data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    context.draw(image, in: CGRect(x: -CGFloat(image.width) / 2, y: -CGFloat(image.height) / 2,
      width: CGFloat(image.width), height: CGFloat(image.height)))
    let snap = { (value: UInt8) -> UInt8 in value > 127 ? 255 : 0 }
    return (snap(pixel[0]), snap(pixel[1]), snap(pixel[2]))
  }
}

private func == (lhs: VideoFrameTests.RGB?, rhs: VideoFrameTests.RGB) -> Bool {
  guard let lhs else { return false }
  return lhs.0 == rhs.0 && lhs.1 == rhs.1 && lhs.2 == rhs.2
}
