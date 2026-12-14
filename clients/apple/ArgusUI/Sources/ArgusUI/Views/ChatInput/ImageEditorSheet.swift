import SwiftUI

/// Edits an attached image before it goes to the agent: rotate, crop, redact, draw, and numbered
/// pins, boxes and arrows with a note each. The Mac's sheet, and the iPad's.
public struct ImageEditorSheet: View {
  @Environment(\.theme) private var theme
  @Environment(\.dismiss) private var dismiss
  /// The video and time a grabbed frame came from.
  let source: String?
  let save: (ImageEdits) -> Void
  @State private var model: ImageEditorModel
  @State private var picture: ImageEditorPicture
  @FocusState private var focused: UUID?

  public init(
    image: PendingImage, tool: ImageEditorModel.Tool = .pin, save: @escaping (ImageEdits) -> Void
  ) {
    source = image.source
    self.save = save
    let picture = ImageEditorPicture(image)
    _picture = State(initialValue: picture)
    _model = State(initialValue: ImageEditorModel(edits: image.edits, imageSize: picture.pixelSize, tool: tool))
  }

  public var body: some View {
    VStack(spacing: 0) {
      header
      Divider()
      HStack(spacing: 0) {
        canvas
          .padding(16)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(theme.bgTertiary)
          .clipped()
        Divider()
        ScrollView {
          ImageEditorMarkList(model: model, isFrame: source != nil, focused: $focused).padding(12)
        }
        .frame(width: 280)
      }
      Divider()
      footer
    }
    #if os(macOS)
      .frame(minWidth: 820, idealWidth: 1000, minHeight: 540, idealHeight: 660)
    #else
      .background(theme.bg)
      // A drag down belongs to the canvas; only Cancel drops the edits.
      .interactiveDismissDisabled()
    #endif
    .background { shortcuts }
    .onChange(of: model.edits.rotation) { _, rotation in picture.rotate(to: rotation) }
    .onChange(of: model.added) { _, id in focused = id }
  }

  @ViewBuilder private var canvas: some View {
    #if os(iOS)
      ZoomingImageEditorCanvas(model: model, picture: picture, focused: focused)
    #else
      ImageEditorCanvas(
        model: model, image: picture.rotated, naturalSize: picture.naturalSize(rotation: model.edits.rotation),
        focused: focused
      )
    #endif
  }

  private var header: some View {
    HStack(spacing: 10) {
      Text(source == nil ? "Edit Image" : "Edit Frame")
        .font(.scaled(size: 14, weight: .semibold))
        .foregroundStyle(theme.text)
      if let source {
        Text(source)
          .font(.scaled(size: 12))
          .monospacedDigit()
          .foregroundStyle(theme.textMuted)
          .lineLimit(1)
          .truncationMode(.middle)
      }
      Spacer()
      Group {
        if model.tool == .crop {
          Menu(model.aspect.label) {
            ForEach(ImageEditorModel.Aspect.allCases) { aspect in
              Button(aspect.label) { model.setAspect(aspect) }
            }
          }
          .fixedSize()
          .clickable()
          .help("Aspect ratio")
          Button("Reset") { model.resetCrop() }
            .disabled(model.edits.crop == nil)
        }
      }
      #if os(iOS)
        // iOS draws a plain button as bare text; the Mac's are bordered.
        .buttonStyle(.bordered)
        .menuStyle(.button)
      #endif
      Picker("Tool", selection: $model.tool) {
        ForEach(ImageEditorModel.Tool.allCases) { tool in
          Label(tool.label, systemImage: tool.icon).tag(tool)
        }
      }
      .pickerStyle(.segmented)
      .labelsHidden()
      .fixedSize()
      .clickable()
      Button { model.rotateLeft() } label: { Label("Rotate Left", systemImage: Icon.rotateLeft) }
        .labelStyle(.iconOnly)
        .help("Rotate Left")
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
  }

  private var footer: some View {
    HStack(spacing: 8) {
      if let warning = model.warning {
        Label(warning, systemImage: Icon.warning)
          .font(.scaled(size: 12))
          .foregroundStyle(theme.warning)
      } else {
        Text(hint)
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textMuted)
      }
      Spacer()
      Button { model.undo() } label: { Label("Undo", systemImage: Icon.undo) }
        .labelStyle(.iconOnly)
        .help("Undo (⌘Z)")
        .disabled(!model.canUndo)
      Button { model.redo() } label: { Label("Redo", systemImage: Icon.redo) }
        .labelStyle(.iconOnly)
        .help("Redo (⇧⌘Z)")
        .disabled(!model.canRedo)
      Group {
        Button("Clear All") { model.clearAll() }
          .disabled(model.edits.isEmpty)
        Button("Cancel") { dismiss() }
          .keyboardShortcut(.cancelAction)
      }
      #if os(iOS)
        .buttonStyle(.bordered)
      #endif
      // ⌘Return: a plain Return belongs to the note being typed, or applies a crop.
      Button("Done") {
        save(model.finished)
        dismiss()
      }
      .keyboardShortcut(.return, modifiers: .command)
      .buttonStyle(.borderedProminent)
      #if os(iOS)
        .foregroundStyle(theme.onAccent)
      #endif
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
  }

  private var hint: String {
    #if os(iOS)
      model.tool.phoneHint
    #else
      model.tool.hint
    #endif
  }

  /// The tool keys, undo and Return, off while a note has the keyboard so it keeps its letters and its own undo.
  private var shortcuts: some View {
    let typing = focused != nil
    return ZStack {
      ForEach(ImageEditorModel.Tool.allCases) { tool in
        Button(tool.label) { model.tool = tool }
          .keyboardShortcut(KeyEquivalent(tool.key), modifiers: [])
      }
      Button("Undo") { model.undo() }
        .keyboardShortcut("z", modifiers: .command)
        .disabled(!model.canUndo)
      Button("Redo") { model.redo() }
        .keyboardShortcut("z", modifiers: [.command, .shift])
        .disabled(!model.canRedo)
      Button("Apply Crop") { model.applyCrop() }
        .keyboardShortcut(.return, modifiers: [])
        .disabled(model.tool != .crop)
    }
    .disabled(typing)
    .opacity(0)
    .frame(width: 0, height: 0)
    .accessibilityHidden(true)
  }
}
