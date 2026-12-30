import SwiftUI

/// A non-image file waiting to go out with the next message.
public struct PendingFile: Identifiable, Sendable, Equatable {
  public let id: UUID
  public let name: String
  public let size: Int
  /// Where the session's agent reads it; nil while it uploads.
  public var path: String?
  /// A video's first frame and length; nil for other files and a video whose frame can't be read.
  public var video: VideoPreview?

  public init(id: UUID = UUID(), name: String, size: Int, path: String? = nil, video: VideoPreview? = nil) {
    self.id = id
    self.name = name
    self.size = size
    self.path = path
    self.video = video
  }

  public var isUploading: Bool { path == nil }

  /// The line the message carries, so the agent knows to open them.
  static func mentions(_ files: [PendingFile]) -> String? {
    let paths = files.compactMap(\.path)
    guard !paths.isEmpty else { return nil }
    let list = paths.map { "@" + $0.replacingOccurrences(of: " ", with: "\\ ") }.joined(separator: " ")
    return "Attached \(paths.count == 1 ? "file" : "files"): \(list)"
  }
}

/// A pending file in the composer: its type icon, name and size, or a spinner while it uploads.
/// Laid out like `PickedElementChip`, so the strip reads as one row of attachments.
public struct PendingFileChip: View {
  @Environment(\.theme) private var theme
  let file: PendingFile

  public init(file: PendingFile) {
    self.file = file
  }

  public var body: some View {
    HStack(spacing: 8) {
      ZStack {
        theme.bgTertiary
        FileTypeIcon(path: file.name, size: 22)
      }
      .frame(width: 44, height: 44)
      .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall - 2))
      VStack(alignment: .leading, spacing: 2) {
        Text(file.name)
          .font(.scaled(size: 12))
          .foregroundStyle(theme.text)
          .lineLimit(1)
          .truncationMode(.middle)
        HStack(spacing: 4) {
          if file.isUploading { ProgressView().controlSize(.mini) }
          Text(file.isUploading ? "Uploading" : ByteCountFormatter.string(fromByteCount: Int64(file.size), countStyle: .file))
        }
        .font(.scaled(size: 10))
        .foregroundStyle(theme.textMuted)
        .lineLimit(1)
      }
      .frame(maxWidth: 160, alignment: .leading)
    }
    .padding(6)
    .frame(height: 56)
    .background(theme.surface, in: .rect(cornerRadius: theme.radiusSmall))
    .overlay {
      RoundedRectangle(cornerRadius: theme.radiusSmall).strokeBorder(theme.border, lineWidth: 1)
    }
    .accessibilityElement(children: .combine)
    .accessibilityLabel(file.isUploading ? "\(file.name), uploading" : "Attached file \(file.name)")
  }
}

/// A pending video: its first frame with a play badge and its length. `open` plays it in the image viewer.
public struct PendingVideoThumbnail: View {
  @Environment(\.theme) private var theme
  let file: PendingFile
  let preview: VideoPreview
  var open: (() -> Void)?

  public init(file: PendingFile, preview: VideoPreview, open: (() -> Void)? = nil) {
    self.file = file
    self.preview = preview
    self.open = open
  }

  public var body: some View {
    let thumbnail = ZStack {
      if let image = PlatformImage(data: preview.frame) {
        Image(platformImage: image).resizable().scaledToFill()
      } else {
        theme.bgTertiary
      }
      if file.isUploading {
        ProgressView().controlSize(.small)
      } else {
        Image(systemName: Icon.play)
          .font(.scaled(size: 10, weight: .bold))
          .foregroundStyle(.white)
          .frame(width: 22, height: 22)
          .background(Circle().fill(.black.opacity(0.55)))
      }
    }
    .frame(width: 56, height: 56)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(alignment: .bottomTrailing) {
      Text(VideoPreview.durationLabel(preview.duration))
        .font(.scaled(size: 9, weight: .semibold).monospacedDigit())
        .foregroundStyle(.white)
        .padding(.horizontal, 3)
        .background(RoundedRectangle(cornerRadius: 3).fill(.black.opacity(0.6)))
        .padding(3)
    }
    .overlay { RoundedRectangle(cornerRadius: theme.radiusSmall).strokeBorder(theme.border, lineWidth: 1) }
    if let open, !file.isUploading {
      Button(action: open) { thumbnail }
        .buttonStyle(.argusPlain)
        .help("Play \(file.name)")
        .accessibilityLabel("Play video \(file.name), \(VideoPreview.durationLabel(preview.duration))")
    } else {
      thumbnail
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(file.isUploading ? "\(file.name), uploading" : "Attached video \(file.name)")
    }
  }
}

/// A pending file as the strip shows it: a video with a frame as a thumbnail, anything else as a file chip.
public struct PendingFileView: View {
  let file: PendingFile
  var openVideo: ((PendingFile) -> Void)?

  public init(file: PendingFile, openVideo: ((PendingFile) -> Void)? = nil) {
    self.file = file
    self.openVideo = openVideo
  }

  public var body: some View {
    if let preview = file.video {
      PendingVideoThumbnail(file: file, preview: preview, open: openVideo.map { open in { open(file) } })
    } else {
      PendingFileChip(file: file)
    }
  }
}
