import SwiftUI

/// A numbered row per pin, box and arrow, with its kind, a note and a remove button.
struct ImageEditorMarkList: View {
  @Environment(\.theme) private var theme
  let model: ImageEditorModel
  let isFrame: Bool
  var focused: FocusState<UUID?>.Binding

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if model.edits.marks.isEmpty {
        Text(
          isFrame
            ? "Pins, boxes and arrows are numbered, and their notes go out with the frame and its time."
            : "Pins, boxes and arrows are numbered, and their notes go out with the image.")
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textMuted)
          .padding(4)
      }
      ForEach(Array(model.edits.marks.enumerated()), id: \.element.id) { offset, mark in
        row(mark, number: offset + 1)
      }
    }
  }

  private func row(_ mark: ImageMark, number: Int) -> some View {
    HStack(alignment: .top, spacing: 8) {
      NumberBadge(number: number, radius: 10)
      VStack(alignment: .leading, spacing: 4) {
        Label(mark.kind.label, systemImage: Self.icon(mark.kind))
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
        TextField("Add a note", text: note(for: mark.id), axis: .vertical)
          .textFieldStyle(.plain)
          .font(.scaled(size: 12))
          .foregroundStyle(theme.text)
          .lineLimit(1...4)
          .focused(focused, equals: mark.id)
          .padding(.horizontal, 6)
          .padding(.vertical, 4)
          .background(theme.bgTertiary, in: .rect(cornerRadius: 4))
          .accessibilityLabel("Note for mark \(number)")
      }
      Button {
        model.removeMark(mark.id)
      } label: {
        Image(systemName: Icon.trash)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
          .padding(4)
          .contentShape(Rectangle())
      }
      .buttonStyle(.argusPlain)
      .help("Remove mark \(number)")
      .accessibilityLabel("Remove mark \(number)")
    }
    .padding(8)
    .background(
      focused.wrappedValue == mark.id ? theme.accent.opacity(0.12) : theme.surface,
      in: .rect(cornerRadius: theme.radiusSmall))
  }

  private func note(for id: UUID) -> Binding<String> {
    Binding(
      get: { model.edits.marks.first { $0.id == id }?.note ?? "" },
      set: { model.setNote($0, for: id) })
  }

  static func icon(_ kind: ImageMark.Kind) -> String {
    switch kind {
    case .pin: Icon.markPin
    case .box: Icon.markBox
    case .arrow: Icon.markArrow
    }
  }
}

/// The picture the editor draws on: decoded once, upright, and turned as the edits are.
@MainActor
@Observable
final class ImageEditorPicture {
  private let base: CGImage?
  private(set) var rotated: CGImage?
  private var rotation = 0
  /// The image's size in points before rotation, for "never up past its own size".
  let pointSize: CGSize
  /// Pixels before rotation, for the edits' own checks.
  let pixelSize: CGSize

  init(_ image: PendingImage) {
    base = Data(base64Encoded: image.attachment.data).flatMap { ImageMarks.decode($0, maxSide: 2400) }
    rotated = base
    pointSize = image.preview.size
    pixelSize = Data(base64Encoded: image.attachment.data).flatMap(ImageMarks.pixelSize) ?? image.preview.size
    rotate(to: image.edits.rotation)
  }

  func rotate(to degrees: Int) {
    guard degrees != rotation else { return }
    rotation = degrees
    rotated = base.flatMap { ImageMarks.rotate($0, by: degrees) }
  }

  func naturalSize(rotation: Int) -> CGSize {
    rotation % 180 == 0 ? pointSize : CGSize(width: pointSize.height, height: pointSize.width)
  }
}
