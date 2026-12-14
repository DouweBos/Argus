#if os(macOS)
  import SwiftUI

  /// Marks up an attached image: click for a numbered pin, drag for a box, and a note on each.
  public struct ImageAnnotationSheet: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let preview: PlatformImage
    /// The video and time a grabbed frame came from.
    let source: String?
    let save: ([ImageMark]) -> Void
    @State private var marks: [ImageMark]
    @State private var tool: ImageMark.Kind
    /// The box being dragged out, in fractions of the image.
    @State private var drawing: CGRect?
    @FocusState private var focused: UUID?

    public init(image: PendingImage, tool: ImageMark.Kind = .pin, save: @escaping ([ImageMark]) -> Void) {
      preview = image.preview
      source = image.source
      self.save = save
      _marks = State(initialValue: image.marks)
      _tool = State(initialValue: tool)
    }

    public var body: some View {
      VStack(spacing: 0) {
        HStack {
          Text(source == nil ? "Annotate Image" : "Annotate Frame")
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
          Picker("Tool", selection: $tool) {
            Label("Pin", systemImage: Icon.markPin).tag(ImageMark.Kind.pin)
            Label("Box", systemImage: Icon.markBox).tag(ImageMark.Kind.box)
          }
          .pickerStyle(.segmented)
          .labelsHidden()
          .fixedSize()
          .clickable()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        Divider()
        HStack(spacing: 0) {
          canvas
            .padding(16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(theme.bgTertiary)
          Divider()
          markList.frame(width: 280)
        }
        Divider()
        HStack(spacing: 8) {
          Text(tool == .pin ? "Click the image to drop a pin" : "Drag across the image to draw a box")
            .font(.scaled(size: 12))
            .foregroundStyle(theme.textMuted)
          Spacer()
          Button("Clear All") { marks = [] }
            .disabled(marks.isEmpty)
          Button("Cancel") { dismiss() }
            .keyboardShortcut(.cancelAction)
          // ⌘Return: a plain Return belongs to the note being typed.
          Button("Done") {
            save(marks)
            dismiss()
          }
          .keyboardShortcut(.return, modifiers: .command)
          .buttonStyle(.borderedProminent)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
      }
      .frame(minWidth: 760, idealWidth: 960, minHeight: 520, idealHeight: 640)
    }

    // MARK: Canvas

    private var canvas: some View {
      GeometryReader { geometry in
        let size = Self.fit(preview.size, in: geometry.size)
        let metrics = ImageMarks.Metrics(imageSize: size)
        ZStack(alignment: .topLeading) {
          Image(platformImage: preview)
            .resizable()
            .frame(width: size.width, height: size.height)
          ForEach(Array(marks.enumerated()), id: \.element.id) { offset, mark in
            MarkOverlay(
              mark: mark, number: offset + 1, size: size, metrics: metrics, isFocused: focused == mark.id)
          }
          if let drawing {
            Rectangle()
              .stroke(Self.markColor, style: StrokeStyle(lineWidth: metrics.line, dash: [6, 4]))
              .frame(width: drawing.width * size.width, height: drawing.height * size.height)
              .offset(x: drawing.minX * size.width, y: drawing.minY * size.height)
          }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .clipped()
        .contentShape(Rectangle())
        .gesture(draw(in: size))
        .clickable()
        .position(x: geometry.size.width / 2, y: geometry.size.height / 2)
      }
      .accessibilityLabel("Image to annotate")
    }

    private func draw(in size: CGSize) -> some Gesture {
      DragGesture(minimumDistance: 0)
        .onChanged { value in
          guard tool == .box else { return }
          drawing = Self.rect(from: value.startLocation, to: value.location, in: size)
        }
        .onEnded { value in
          defer { drawing = nil }
          let mark: ImageMark
          switch tool {
          case .pin:
            let point = Self.clamp(value.location, in: size)
            mark = ImageMark(kind: .pin, x: point.x / size.width, y: point.y / size.height)
          case .box:
            let rect = Self.rect(from: value.startLocation, to: value.location, in: size)
            // A click with the box tool is a slip, not a box.
            guard rect.width * size.width >= 6, rect.height * size.height >= 6 else { return }
            mark = ImageMark(kind: .box, x: rect.minX, y: rect.minY, width: rect.width, height: rect.height)
          }
          marks.append(mark)
          focused = mark.id
        }
    }

    // MARK: List

    private var markList: some View {
      ScrollView {
        VStack(alignment: .leading, spacing: 6) {
          if marks.isEmpty {
            Text(
              source == nil
                ? "Pins and boxes are numbered, and their notes go out with the image."
                : "Pins and boxes are numbered, and their notes go out with the frame and its time.")
              .font(.scaled(size: 12))
              .foregroundStyle(theme.textMuted)
              .padding(4)
          }
          ForEach(Array(marks.enumerated()), id: \.element.id) { offset, mark in
            row(mark, number: offset + 1)
          }
        }
        .padding(12)
      }
    }

    private func row(_ mark: ImageMark, number: Int) -> some View {
      HStack(alignment: .top, spacing: 8) {
        NumberBadge(number: number, radius: 10)
        VStack(alignment: .leading, spacing: 4) {
          Label(mark.kind == .pin ? "Pin" : "Box", systemImage: mark.kind == .pin ? Icon.markPin : Icon.markBox)
            .font(.scaled(size: 11))
            .foregroundStyle(theme.textMuted)
          TextField("Add a note", text: note(for: mark.id), axis: .vertical)
            .textFieldStyle(.plain)
            .font(.scaled(size: 12))
            .foregroundStyle(theme.text)
            .lineLimit(1...4)
            .focused($focused, equals: mark.id)
            .padding(.horizontal, 6)
            .padding(.vertical, 4)
            .background(theme.bgTertiary, in: .rect(cornerRadius: 4))
            .accessibilityLabel("Note for mark \(number)")
        }
        Button {
          marks.removeAll { $0.id == mark.id }
        } label: {
          Image(systemName: Icon.trash)
            .font(.scaled(size: 11))
            .foregroundStyle(theme.textMuted)
            .padding(4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.argusPlain)
        .help("Remove mark \(number)")
      }
      .padding(8)
      .background(
        focused == mark.id ? theme.accent.opacity(0.12) : theme.surface, in: .rect(cornerRadius: theme.radiusSmall))
    }

    private func note(for id: UUID) -> Binding<String> {
      Binding(
        get: { marks.first { $0.id == id }?.note ?? "" },
        set: { value in
          guard let index = marks.firstIndex(where: { $0.id == id }) else { return }
          marks[index].note = value
        })
    }

    // MARK: Geometry

    static let markColor = Color(red: ImageMarks.rgb.red, green: ImageMarks.rgb.green, blue: ImageMarks.rgb.blue)

    /// The image scaled to fit, never up past its own size.
    static func fit(_ image: CGSize, in box: CGSize) -> CGSize {
      guard image.width > 0, image.height > 0, box.width > 0, box.height > 0 else { return .zero }
      let scale = min(box.width / image.width, box.height / image.height, 1)
      return CGSize(width: image.width * scale, height: image.height * scale)
    }

    static func clamp(_ point: CGPoint, in size: CGSize) -> CGPoint {
      CGPoint(x: min(max(point.x, 0), size.width), y: min(max(point.y, 0), size.height))
    }

    /// The rect between two points, clamped to the image, as fractions of it.
    static func rect(from start: CGPoint, to end: CGPoint, in size: CGSize) -> CGRect {
      guard size.width > 0, size.height > 0 else { return .zero }
      let a = clamp(start, in: size)
      let b = clamp(end, in: size)
      return CGRect(
        x: min(a.x, b.x) / size.width, y: min(a.y, b.y) / size.height,
        width: abs(a.x - b.x) / size.width, height: abs(a.y - b.y) / size.height)
    }
  }

  /// A mark as it will be drawn into the image, at the preview's scale.
  private struct MarkOverlay: View {
    let mark: ImageMark
    let number: Int
    let size: CGSize
    let metrics: ImageMarks.Metrics
    let isFocused: Bool

    var body: some View {
      let origin = CGPoint(x: mark.x * size.width, y: mark.y * size.height)
      ZStack(alignment: .topLeading) {
        if mark.kind == .box {
          Rectangle()
            .strokeBorder(ImageAnnotationSheet.markColor, lineWidth: metrics.line)
            .frame(width: mark.width * size.width, height: mark.height * size.height)
            .offset(x: origin.x, y: origin.y)
        }
        NumberBadge(number: number, radius: metrics.radius)
          .scaleEffect(isFocused ? 1.25 : 1)
          .offset(x: origin.x - metrics.radius, y: origin.y - metrics.radius)
      }
      .allowsHitTesting(false)
      .animation(.easeOut(duration: 0.12), value: isFocused)
    }
  }

  /// The mark's number in a filled circle, as drawn into the sent image.
  struct NumberBadge: View {
    let number: Int
    let radius: CGFloat

    var body: some View {
      Text("\(number)")
        .font(.system(size: radius * 1.1, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: radius * 2, height: radius * 2)
        .background(Circle().fill(ImageAnnotationSheet.markColor))
        .overlay(Circle().strokeBorder(.white, lineWidth: max(1.5, radius * 0.14)))
    }
  }
#endif
