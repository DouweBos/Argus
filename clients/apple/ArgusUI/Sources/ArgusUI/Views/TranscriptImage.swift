import ArgusCore
import ArgusKit
import SwiftUI

/// A transcript image, fetched when it comes into view and cached by the store.
///
/// `siblings` is the set this image belongs to — the other attachments on the
/// same message, or the other blocks in the same tool result — so opening one
/// gives you a pager over all of them rather than a dead end.
public struct TranscriptImage: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(ImageViewerState.self) private var viewer

  let agentKey: String
  let ref: RemoteImageRef
  var siblings: [RemoteImageRef]?
  var maxHeight: CGFloat = 220

  public init(
    agentKey: String, ref: RemoteImageRef, siblings: [RemoteImageRef]? = nil, maxHeight: CGFloat = 220
  ) {
    self.agentKey = agentKey
    self.ref = ref
    self.siblings = siblings
    self.maxHeight = maxHeight
  }

  /// An image known only by id: an attachment seeded with its bytes, or one from an older computer.
  public init(agentKey: String, imageId: String, siblings: [String]? = nil, maxHeight: CGFloat = 220) {
    self.init(
      agentKey: agentKey, ref: RemoteImageRef(imageId: imageId, mediaType: "image/png"),
      siblings: siblings?.map { RemoteImageRef(imageId: $0, mediaType: "image/png") }, maxHeight: maxHeight)
  }

  private var group: [RemoteImageRef] { siblings ?? [ref] }

  private var entry: ChatImageCache.Entry { host.chatImages.entry(ref, agentKey: agentKey) }

  /// Known before the bytes arrive, so the chat doesn't jump when they do.
  private var knownAspect: CGFloat? {
    guard let width = ref.width, let height = ref.height, width > 0, height > 0 else { return nil }
    return CGFloat(width) / CGFloat(height)
  }

  public var body: some View {
    let image = host.cachedImage(agentId: agentKey, imageId: ref.imageId)
      .flatMap { PlatformImage(data: $0.data) }
    Group {
      if let image {
        loaded(image)
      } else {
        placeholder(failed: entry.state == .failed)
      }
    }
    // Reruns when an evicted image is shown again, so it comes back from disk.
    .task(id: image == nil) {
      guard image == nil else { return }
      host.chatImages.register(group, agentKey: agentKey)
      host.chatImages.request(ref, agentKey: agentKey)
    }
  }

  private func loaded(_ image: PlatformImage) -> some View {
    // A button, not a tap gesture: reachable by keyboard and VoiceOver.
    Button {
      host.chatImages.register(group, agentKey: agentKey)
      let ids = group.map(\.imageId)
      viewer.present(agentKey: agentKey, imageIds: ids, at: ids.firstIndex(of: ref.imageId) ?? 0)
    } label: {
      // Capped in width too, so it measures as wide as it draws: a bare
      // max height reports the full width offered with the image centred in it.
      Image(platformImage: image)
        .resizable()
        .scaledToFit()
        .frame(maxWidth: maxHeight * Self.aspect(image), maxHeight: maxHeight)
        .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel("Open image")
  }

  @ViewBuilder
  private func placeholder(failed: Bool) -> some View {
    let frame = RoundedRectangle(cornerRadius: theme.radiusSmall)
      .fill(theme.bgHover)
      .overlay {
        if failed { failure } else { ProgressView().controlSize(.small) }
      }
    if let aspect = knownAspect {
      frame
        .aspectRatio(aspect, contentMode: .fit)
        .frame(maxWidth: maxHeight * aspect, maxHeight: maxHeight)
    } else {
      frame.frame(height: min(80, maxHeight))
    }
  }

  /// The line and button when there's room, the warning and a retry icon when there isn't.
  private var failure: some View {
    ViewThatFits {
      VStack(spacing: 6) {
        HStack(spacing: 6) {
          Image(systemName: Icon.warning)
            .foregroundStyle(theme.warning)
          Text("Couldn't load image")
            .foregroundStyle(theme.textSecondary)
        }
        .font(.scaled(.caption))
        Btn(label: "Retry", tone: .secondary, small: true, icon: Icon.refresh, action: retry)
          .fixedSize()
      }
      .padding(8)
      VStack(spacing: 6) {
        Image(systemName: Icon.warning)
          .font(.scaled(.caption))
          .foregroundStyle(theme.warning)
        IconBtn(systemName: Icon.refresh, label: "Retry", size: 13, action: retry)
      }
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel("Couldn't load image")
  }

  private func retry() {
    host.chatImages.request(ref, agentKey: agentKey, retry: true)
  }

  private static func aspect(_ image: PlatformImage) -> CGFloat {
    image.size.height > 0 ? image.size.width / image.size.height : 1
  }
}
