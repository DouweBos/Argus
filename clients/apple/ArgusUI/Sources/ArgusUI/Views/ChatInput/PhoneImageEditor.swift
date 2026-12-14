#if os(iOS)
  import SwiftUI
  import UIKit

  /// The image editor full screen: tools in a bottom bar, the mark list in a drawer under the canvas,
  /// Cancel and Done in the navigation bar. Two fingers zoom and pan; one always draws.
  public struct PhoneImageEditor: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let source: String?
    let save: (ImageEdits) -> Void
    @State private var model: ImageEditorModel
    @State private var picture: ImageEditorPicture
    @State private var showsMarks: Bool
    @FocusState private var focused: UUID?

    public init(
      image: PendingImage, tool: ImageEditorModel.Tool = .pin, showsMarks: Bool = false,
      save: @escaping (ImageEdits) -> Void
    ) {
      source = image.source
      self.save = save
      let picture = ImageEditorPicture(image)
      _picture = State(initialValue: picture)
      _model = State(initialValue: ImageEditorModel(edits: image.edits, imageSize: picture.pixelSize, tool: tool))
      _showsMarks = State(initialValue: showsMarks)
    }

    public var body: some View {
      NavigationStack {
        VStack(spacing: 0) {
          canvas
          actionRow
          drawer
          toolBar
        }
        .background(theme.bg)
        .navigationTitle(source == nil ? "Edit Image" : "Edit Frame")
        .navigationSubtitleCompat(source)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
          ToolbarItem(placement: .confirmationAction) {
            Button("Done") {
              save(model.finished)
              dismiss()
            }
            .fontWeight(.semibold)
          }
        }
      }
      .onChange(of: model.edits.rotation) { _, rotation in picture.rotate(to: rotation) }
      .onChange(of: model.added) { _, id in
        guard id != nil else { return }
        showsMarks = true
      }
    }

    private var canvas: some View {
      ZoomingImageEditorCanvas(model: model, picture: picture, focused: focused)
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(theme.bgTertiary)
        .clipped()
    }

    /// The hint or the cut-marks warning, then rotate, undo, redo and Clear All; the aspect menu in Crop.
    private var actionRow: some View {
      VStack(alignment: .leading, spacing: 6) {
        if let warning = model.warning {
          Label(warning, systemImage: Icon.warning)
            .font(.scaled(size: 12))
            .foregroundStyle(theme.warning)
        }
        actionButtons
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 10)
    }

    private var actionButtons: some View {
      HStack(spacing: 14) {
        if model.tool == .crop {
          Menu {
            ForEach(ImageEditorModel.Aspect.allCases) { aspect in
              Button(aspect.label) { model.setAspect(aspect) }
            }
            Button("Reset") { model.resetCrop() }
          } label: {
            Label(model.aspect.label, systemImage: Icon.crop).font(.scaled(size: 13, weight: .medium))
          }
          .accessibilityLabel("Aspect ratio, \(model.aspect.label)")
        }
        if model.warning == nil, model.tool != .crop {
          Text(model.tool.phoneHint)
            .font(.scaled(size: 12))
            .foregroundStyle(theme.textMuted)
            .lineLimit(2)
        }
        Spacer(minLength: 0)
        iconButton(Icon.rotateLeft, "Rotate Left") { model.rotateLeft() }
        iconButton(Icon.undo, "Undo") { model.undo() }.disabled(!model.canUndo)
        iconButton(Icon.redo, "Redo") { model.redo() }.disabled(!model.canRedo)
        Button("Clear All", role: .destructive) { model.clearAll() }
          .font(.scaled(size: 13))
          .disabled(model.edits.isEmpty)
      }
    }

    /// The mark list, folded under the canvas until wanted.
    private var drawer: some View {
      VStack(spacing: 0) {
        Divider()
        Button {
          withAnimation(.easeOut(duration: 0.2)) { showsMarks.toggle() }
        } label: {
          HStack {
            Text(model.edits.marks.isEmpty ? "Marks" : "Marks (\(model.edits.marks.count))")
              .font(.scaled(size: 13, weight: .semibold))
              .foregroundStyle(theme.text)
            Spacer()
            Image(systemName: showsMarks ? "chevron.down" : "chevron.up")
              .font(.scaled(size: 12, weight: .semibold))
              .foregroundStyle(theme.textMuted)
          }
          .padding(.horizontal, 16)
          .padding(.vertical, 10)
          .contentShape(Rectangle())
        }
        .buttonStyle(.argusPlain)
        .accessibilityLabel(showsMarks ? "Hide marks" : "Show marks")
        if showsMarks {
          ScrollView {
            ImageEditorMarkList(model: model, isFrame: source != nil, focused: $focused)
              .padding(.horizontal, 12)
              .padding(.bottom, 8)
          }
          .frame(maxHeight: 220)
          .fixedSize(horizontal: false, vertical: true)
        }
      }
      .background(theme.surface)
    }

    private var toolBar: some View {
      HStack(spacing: 0) {
        ForEach(ImageEditorModel.Tool.allCases) { tool in
          Button {
            model.tool = tool
          } label: {
            VStack(spacing: 3) {
              Image(systemName: tool.icon).font(.scaled(size: 17))
              Text(tool.label).font(.scaled(size: 10, weight: .medium))
            }
            .foregroundStyle(model.tool == tool ? theme.accent : theme.textMuted)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
          }
          .buttonStyle(.argusPlain)
          .accessibilityLabel(tool.label)
          .accessibilityAddTraits(model.tool == tool ? .isSelected : [])
        }
      }
      .padding(.horizontal, 8)
      .padding(.vertical, 6)
      .background(theme.surface)
      .overlay(alignment: .top) { Divider() }
    }

    private func iconButton(_ icon: String, _ label: String, action: @escaping () -> Void) -> some View {
      Button(action: action) {
        Image(systemName: icon).font(.scaled(size: 16)).frame(width: 32, height: 32).contentShape(Rectangle())
      }
      .buttonStyle(.argusPlain)
      .foregroundStyle(theme.text)
      .accessibilityLabel(label)
    }
  }

  extension View {
    /// A grabbed frame's label under the title.
    @ViewBuilder fileprivate func navigationSubtitleCompat(_ subtitle: String?) -> some View {
      if let subtitle, #available(iOS 26.0, *) {
        navigationSubtitle(subtitle)
      } else {
        self
      }
    }
  }
#endif
