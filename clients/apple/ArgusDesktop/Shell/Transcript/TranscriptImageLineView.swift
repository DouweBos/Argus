import AppKit
import ArgusCore
import ArgusUI
import SwiftUI

/// A line of images an agent shows by path, hosted in the message's stack like
/// a diagram. Its height comes from `AgentImageLayout` and the cache's state,
/// and the row measures again when an image lands (`ChatImageCache.localRevision`).
final class TranscriptImageLineView: NSView {
  private let host = NSHostingView(rootView: AnyView(EmptyView()))
  private var shown: (images: [MarkdownImageLine.Image], siblings: [MarkdownImageLine.Image], agentKey: String, theme: Theme)?

  override var isFlipped: Bool { true }

  init() {
    super.init(frame: .zero)
    host.sizingOptions = []
    addSubview(host)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  /// `context` carries the pane's environment: the store, the viewer and the theme.
  func setContent(
    _ images: [MarkdownImageLine.Image], siblings: [MarkdownImageLine.Image], context: TranscriptImageContext?
  ) {
    guard let context else {
      shown = nil
      host.rootView = AnyView(EmptyView())
      return
    }
    let theme = context.environment.theme
    if let shown, shown.images == images, shown.siblings == siblings, shown.agentKey == context.agentKey,
      shown.theme == theme
    {
      return
    }
    shown = (images, siblings, context.agentKey, theme)
    host.rootView = AnyView(
      AgentMessageImages(agentKey: context.agentKey, images: images, siblings: siblings)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .environment(\.self, context.environment))
  }

  override func layout() {
    super.layout()
    host.frame = bounds
  }
}

/// What a message's image lines need from the pane around it.
struct TranscriptImageContext {
  let agentKey: String
  let environment: EnvironmentValues
  let cache: ChatImageCache?
}
