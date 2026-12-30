import ArgusKit
import Foundation

/// Transcript images before their bytes arrive, and after a fetch failed: a
/// message with two attachments and a screenshot the agent read.
extension GalleryFixtures {
  public enum ChatImageScenario: Sendable {
    case loading
    case failed
  }

  private static func chatImage(_ id: String, _ width: Int?, _ height: Int?, seed: Character) -> RemoteImageRef {
    RemoteImageRef(
      imageId: id, mediaType: "image/png", sha256: String(repeating: seed, count: 64),
      bytes: width == nil ? nil : 1_400_000, width: width, height: height)
  }

  /// A phone screenshot, a desktop one and one from a computer that doesn't say its size.
  public static let chatImageAttachments = [
    chatImage("att-1", 1179, 2556, seed: "a"),
    chatImage("att-2", 2880, 1800, seed: "b"),
  ]
  public static let chatImageScreenshot = chatImage("shot-1", 1206, 2622, seed: "c")
  public static let chatImageUnsized = chatImage("shot-2", nil, nil, seed: "d")

  public static var chatImageMessage: RemoteMessage {
    RemoteMessage(
      id: "img-m1", role: .user, textBlocks: ["The tab bar overlaps the home indicator on both of these"],
      images: chatImageAttachments)
  }

  public static var chatImageReadCall: RemoteToolCall {
    let blocks = try! JSONSerialization.jsonObject(
      with: ProtocolCodec.encoder.encode([RemoteToolResultBlock.image(chatImageScreenshot), .image(chatImageUnsized)]))
    let json = GalleryJSON.encode([
      "id": "img-read", "name": "Read", "input": ["file_path": "/tmp/argus-shot.png"],
      "result_blocks": blocks, "status": "done",
    ])
    return try! ProtocolCodec.decoder.decode(RemoteToolCall.self, from: Data(json.utf8))
  }

  /// Puts every image of the story in `scenario`'s state without fetching.
  @MainActor
  public static func seedChatImages(_ host: HostStore, _ scenario: ChatImageScenario) {
    let state: ChatImageCache.State = scenario == .loading ? .loading : .failed
    for ref in chatImageAttachments + [chatImageScreenshot, chatImageUnsized] {
      host.chatImages.preview(ref, agentKey: transcriptAgent, state: state)
    }
  }
}
