import ArgusKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// An agent's reply that shows two screenshots by path on a line of their
/// own, in each state those images take; and one that names an image
/// mid-sentence, which stays text.
extension GalleryFixtures {
  public enum AgentImageScenario: Sendable {
    case loaded
    case loading
    /// The first one the computer won't serve, the second failed to fetch.
    case unavailable
  }

  public static let agentImagePaths = [
    "/Users/dev/.argus/worktrees/luma-argus-worktrees/slot-03/.argus/shots/home-dark.png",
    "/Users/dev/.argus/worktrees/luma-argus-worktrees/slot-03/.argus/shots/home-light.png",
  ]

  public static var agentImageMarkdown: String {
    """
    The tab bar now sits above the home indicator in both themes:

    ![Home screen, dark](\(agentImagePaths[0])) ![Home screen, light](\(agentImagePaths[1]))

    The inset comes from the safe area instead of a fixed 34 pt, so it holds on iPad too. \
    Yesterday's build is ![before](/tmp/before.png) for comparison, and the design is at \
    ![spec](https://example.com/spec.png).
    """
  }

  public static var agentImageMessage: RemoteMessage {
    RemoteMessage(id: "agent-img-m1", role: .assistant, textBlocks: [agentImageMarkdown])
  }

  /// Puts both images in `scenario`'s state without fetching.
  @MainActor
  public static func seedAgentImages(_ host: HostStore, _ scenario: AgentImageScenario) {
    let states: [ChatImageCache.State] =
      switch scenario {
      case .loaded:
        [
          .loaded(.init(data: phoneShot(dark: true), mediaType: "image/png")),
          .loaded(.init(data: phoneShot(dark: false), mediaType: "image/png")),
        ]
      case .loading: [.loading, .loading]
      case .unavailable: [.unavailable, .failed]
      }
    for (path, state) in zip(agentImagePaths, states) {
      host.chatImages.previewLocal(agentKey: transcriptAgent, path: path, state: state)
    }
  }

  /// A phone screen drawn in blocks: a title bar, rows and a tab bar.
  public static func phoneShot(dark: Bool) -> Data {
    let width = 390
    let height = 844
    let context = CGContext(
      data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let background: CGFloat = dark ? 0.08 : 0.97
    let surface: CGFloat = dark ? 0.16 : 0.9
    let ink: CGFloat = dark ? 0.75 : 0.35
    context.setFillColor(gray: background, alpha: 1)
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    // Core Graphics counts from the bottom: the tab bar first, above the home indicator.
    context.setFillColor(gray: surface, alpha: 1)
    context.fill(CGRect(x: 0, y: 34, width: width, height: 64))
    context.setFillColor(red: 0.35, green: 0.45, blue: 0.95, alpha: 1)
    for (index, x) in [48, 146, 244, 342].enumerated() {
      context.setAlpha(index == 0 ? 1 : 0.35)
      context.fillEllipse(in: CGRect(x: x - 12, y: 54, width: 24, height: 24))
    }
    context.setAlpha(1)
    context.setFillColor(gray: ink, alpha: 1)
    context.fill(CGRect(x: 128, y: 10, width: 134, height: 5))
    for row in 0..<7 {
      let y = height - 190 - row * 84
      context.setFillColor(gray: surface, alpha: 1)
      context.fill(CGRect(x: 20, y: y, width: width - 40, height: 68))
      context.setFillColor(red: 0.35, green: 0.45, blue: 0.95, alpha: 0.8)
      context.fillEllipse(in: CGRect(x: 34, y: y + 16, width: 36, height: 36))
      context.setFillColor(gray: ink, alpha: 1)
      context.fill(CGRect(x: 84, y: y + 38, width: 180 - row * 12, height: 10))
      context.setFillColor(gray: ink, alpha: 0.5)
      context.fill(CGRect(x: 84, y: y + 18, width: 120 + row * 9, height: 8))
    }
    context.setFillColor(gray: ink, alpha: 1)
    context.fill(CGRect(x: 20, y: height - 110, width: 150, height: 22))
    let out = NSMutableData()
    let destination = CGImageDestinationCreateWithData(out, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    CGImageDestinationFinalize(destination)
    return out as Data
  }
}
