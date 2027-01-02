import ArgusCore
import ArgusKit
import SwiftUI

/// What an agent's message shows by path: its agent, and every image line in
/// it, which the viewer pages across. Set on an agent's messages only, never a person's.
public struct AgentMessageImageContext: Equatable {
  public let agentKey: String
  public let images: [MarkdownImageLine.Image]

  public init(agentKey: String, images: [MarkdownImageLine.Image]) {
    self.agentKey = agentKey
    self.images = images
  }

  /// Nil when the message draws none.
  public init?(agentKey: String, markdown: String) {
    let images = AgentImageLine.all(in: markdown)
    guard !images.isEmpty else { return nil }
    self.init(agentKey: agentKey, images: images)
  }
}

extension EnvironmentValues {
  @Entry public var agentMessageImages: AgentMessageImageContext?
}

/// Where a line's images sit, known before they draw so the Mac can size its
/// rows from it: each fits the width and 220 pt of height, an image not yet
/// here (or not shown) is 240 × 80, and they wrap in rows.
public enum AgentImageLayout {
  public static let maxHeight: CGFloat = 220
  public static let placeholder = CGSize(width: 240, height: 80)
  public static let spacing: CGFloat = 8

  /// `natural` in pixels, nil until the image is here.
  public static func size(natural: CGSize?, width: CGFloat) -> CGSize {
    let width = max(width, 1)
    guard let natural, natural.width > 0, natural.height > 0 else {
      return CGSize(width: min(placeholder.width, width), height: placeholder.height)
    }
    var height = min(maxHeight, natural.height)
    var fitted = height * natural.width / natural.height
    if fitted > width {
      fitted = width
      height = width * natural.height / natural.width
    }
    return CGSize(width: max(1, fitted.rounded()), height: max(1, height.rounded()))
  }

  public static func frames(_ naturals: [CGSize?], width: CGFloat) -> [CGRect] {
    var frames: [CGRect] = []
    var x: CGFloat = 0
    var y: CGFloat = 0
    var rowHeight: CGFloat = 0
    for natural in naturals {
      let size = size(natural: natural, width: width)
      if x > 0, x + size.width > width {
        y += rowHeight + spacing
        x = 0
        rowHeight = 0
      }
      frames.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
      x += size.width + spacing
      rowHeight = max(rowHeight, size.height)
    }
    return frames
  }

  public static func height(_ naturals: [CGSize?], width: CGFloat) -> CGFloat {
    frames(naturals, width: width).map(\.maxY).max() ?? 0
  }

  /// A line's height as `cache` has its images now.
  @MainActor
  public static func height(
    of images: [MarkdownImageLine.Image], agentKey: String, cache: ChatImageCache?, width: CGFloat
  ) -> CGFloat {
    height(images.map { cache?.localImageSize(agentKey: agentKey, path: $0.source) }, width: width)
  }
}

/// One line of an agent's message that is only images, drawn in its place
/// (spec/components/transcript-image.md, "In an agent message").
public struct AgentMessageImages: View {
  @Environment(HostStore.self) private var host

  let agentKey: String
  let images: [MarkdownImageLine.Image]
  /// Every image in the message, for the viewer to page across.
  let siblings: [MarkdownImageLine.Image]

  public init(agentKey: String, images: [MarkdownImageLine.Image], siblings: [MarkdownImageLine.Image]) {
    self.agentKey = agentKey
    self.images = images
    self.siblings = siblings
  }

  public var body: some View {
    let naturals = images.map { host.chatImages.localImageSize(agentKey: agentKey, path: $0.source) }
    AgentImageFlow(naturals: naturals) {
      ForEach(Array(images.enumerated()), id: \.offset) { _, image in
        AgentMessageImage(agentKey: agentKey, image: image, siblings: siblings)
      }
    }
  }
}

extension AgentMessageImages {
  /// The viewer's pages for a message's images, and where `path` is among
  /// them: one page per file, however often the message shows it.
  static func pages(_ siblings: [MarkdownImageLine.Image], at path: String) -> (ids: [String], index: Int) {
    var seen = Set<String>()
    var ids = siblings.map { ChatImageCache.localImageId(path: $0.source) }.filter { seen.insert($0).inserted }
    let id = ChatImageCache.localImageId(path: path)
    if !ids.contains(id) { ids = [id] }
    return (ids, ids.firstIndex(of: id) ?? 0)
  }
}

/// `AgentImageLayout`'s frames, so what draws is what the Mac measured.
private struct AgentImageFlow: SwiftUI.Layout {
  let naturals: [CGSize?]

  private func width(_ proposal: ProposedViewSize) -> CGFloat {
    guard let width = proposal.width, width.isFinite else { return 10_000 }
    return width
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let frames = AgentImageLayout.frames(naturals, width: width(proposal))
    return CGSize(width: frames.map(\.maxX).max() ?? 0, height: frames.map(\.maxY).max() ?? 0)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let frames = AgentImageLayout.frames(naturals, width: bounds.width)
    for (subview, frame) in zip(subviews, frames) {
      subview.place(
        at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
    }
  }
}

private struct AgentMessageImage: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(ImageViewerState.self) private var viewer

  let agentKey: String
  let image: MarkdownImageLine.Image
  let siblings: [MarkdownImageLine.Image]

  private var path: String { image.source }

  var body: some View {
    let state = host.chatImages.localEntry(agentKey: agentKey, path: path).state
    Group {
      switch state {
      case .loaded(let cached):
        if let decoded = PlatformImage(data: cached.data) {
          loaded(decoded)
        } else {
          TranscriptImagePlaceholder(kind: .unavailable)
        }
      case .failed?:
        TranscriptImagePlaceholder(kind: .failed(retry: retry))
      case .unavailable?:
        TranscriptImagePlaceholder(kind: .unavailable)
      case .loading?, nil:
        TranscriptImagePlaceholder(kind: .loading)
      }
    }
    // Each time it's shown: fetched if it isn't here, checked for changes if it is.
    .task(id: state == nil) {
      host.chatImages.requestLocal(agentKey: agentKey, path: path)
    }
  }

  private func loaded(_ decoded: PlatformImage) -> some View {
    // A button, not a tap gesture: reachable by keyboard and VoiceOver.
    Button(action: open) {
      Image(platformImage: decoded)
        .resizable()
        .interpolation(.high)
        .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
        // A white screenshot on a white canvas still has an edge.
        .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall).strokeBorder(theme.border, lineWidth: 1))
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel(image.alt.isEmpty ? "Image" : image.alt)
    .accessibilityHint("Opens the image viewer")
  }

  private func open() {
    let pages = AgentMessageImages.pages(siblings, at: path)
    viewer.present(agentKey: agentKey, imageIds: pages.ids, at: pages.index)
  }

  private func retry() {
    host.chatImages.requestLocal(agentKey: agentKey, path: path, retry: true)
  }
}
