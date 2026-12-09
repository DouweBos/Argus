import AVKit
import ArgusCore
import SwiftUI

/// An image or video file a message links to, shown in the image viewer.
public struct ViewerFile: Equatable, Sendable {
  public enum Kind: String, Sendable {
    case image, video

    public static func of(path: String) -> Kind? {
      switch (path as NSString).pathExtension.lowercased() {
      case "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "heif", "tif", "tiff": .image
      case "mp4", "mov", "m4v": .video
      default: nil
      }
    }
  }

  public let sessionId: String
  public let path: String
  public let kind: Kind

  public var name: String { (path as NSString).lastPathComponent }
}

/// A viewer file's bytes, ready to show.
public enum ViewerFileContent {
  case image(PlatformImage, URL)
  case video(AVPlayer, URL, size: CGSize)

  public var url: URL {
    switch self {
    case .image(_, let url), .video(_, let url, _): url
    }
  }

  public var size: CGSize {
    switch self {
    case .image(let image, _): image.size
    case .video(_, _, let size): size
    }
  }
}

extension ViewerFile {
  /// Straight off the disk when the host shares it, else through `files.read_bytes` (8 MB at most).
  @MainActor
  public func load(from host: HostStore) async throws -> ViewerFileContent {
    let url = try await localURL(host: host)
    switch kind {
    case .image:
      let data = try await Task.detached { try Data(contentsOf: url) }.value
      guard let image = PlatformImage(data: data) else {
        throw GatewayErrorPayload(code: "bad_data", message: "This image couldn't be read.")
      }
      return .image(image, url)
    case .video:
      return .video(AVPlayer(url: url), url, size: await Self.videoSize(url))
    }
  }

  @MainActor
  private func localURL(host: HostStore) async throws -> URL {
    if host.backend?.kind == .local, path.hasPrefix("/"), FileManager.default.fileExists(atPath: path) {
      return URL(fileURLWithPath: path)
    }
    let data = try await host.readFileBytes(sessionId: sessionId, path: path)
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("Argus Media", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let url = folder.appendingPathComponent(UUID().uuidString).appendingPathExtension(
      (path as NSString).pathExtension)
    try data.write(to: url)
    return url
  }

  /// As it plays, rotation included; 16:9 when unknown.
  private static func videoSize(_ url: URL) async -> CGSize {
    let fallback = CGSize(width: 1280, height: 720)
    guard let track = try? await AVURLAsset(url: url).loadTracks(withMediaType: .video).first,
      let (size, transform) = try? await track.load(.naturalSize, .preferredTransform)
    else { return fallback }
    let shown = size.applying(transform)
    let width = abs(shown.width)
    let height = abs(shown.height)
    return width > 0 && height > 0 ? CGSize(width: width, height: height) : fallback
  }
}

/// Loads a viewer file and shows it at `size`, or why it couldn't.
public struct ViewerFileView: View {
  @Environment(HostStore.self) private var host
  @Environment(\.theme) private var theme
  let file: ViewerFile
  let tint: Color?
  let onLoad: (ViewerFileContent?) -> Void
  let fit: (CGSize) -> CGSize

  @State private var phase: Phase = .loading

  private enum Phase {
    case loading
    case loaded(ViewerFileContent)
    case failed(String)
  }

  /// `fit` maps the media's own size to the size to draw it at.
  public init(
    file: ViewerFile, tint: Color? = nil, fit: @escaping (CGSize) -> CGSize,
    onLoad: @escaping (ViewerFileContent?) -> Void = { _ in }
  ) {
    self.file = file
    self.tint = tint
    self.fit = fit
    self.onLoad = onLoad
  }

  public var body: some View {
    Group {
      switch phase {
      case .loading:
        ProgressView().controlSize(.small).tint(tint).frame(width: 240, height: 160)
      case .failed(let message):
        VStack(spacing: 8) {
          Image(systemName: Icon.warning).font(.scaled(size: 20))
          Text(message).font(.scaled(size: 13)).multilineTextAlignment(.center)
        }
        .foregroundStyle(tint ?? theme.textSecondary)
        .frame(width: 280, height: 160)
      case .loaded(let content):
        let size = fit(content.size)
        switch content {
        case .image(let image, _):
          Image(platformImage: image)
            .resizable()
            .interpolation(.high)
            .frame(width: size.width, height: size.height)
            .accessibilityLabel(file.name)
        case .video(let player, _, _):
          VideoPlayer(player: player)
            .frame(width: size.width, height: size.height)
            .onAppear { player.play() }
            .onDisappear { player.pause() }
            .accessibilityLabel(file.name)
        }
      }
    }
    .task(id: file) {
      phase = .loading
      do {
        let content = try await file.load(from: host)
        phase = .loaded(content)
        onLoad(content)
      } catch {
        phase = .failed((error as? LocalizedError)?.errorDescription ?? "This file couldn't be opened.")
        onLoad(nil)
      }
    }
  }
}
