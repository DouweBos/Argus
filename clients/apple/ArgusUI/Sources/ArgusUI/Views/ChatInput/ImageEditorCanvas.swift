import SwiftUI

/// The image editor's canvas, shared by the Mac sheet and the phone's full-screen editor: the image scaled to fit,
/// cropped in every tool but Crop, with its redactions, strokes and marks drawn as they will be sent.
struct ImageEditorCanvas: View {
  let model: ImageEditorModel
  /// The rotated image to show.
  let image: CGImage?
  /// The rotated image's size in points: the canvas never scales it up past this.
  let naturalSize: CGSize
  var focused: UUID?
  /// The phone's pinch: applied after the gesture, so drawing stays in image coordinates.
  var zoom: CGFloat = 1
  var pan: CGSize = .zero

  var body: some View {
    GeometryReader { geometry in
      let cropping = model.tool == .crop
      let region = cropping ? CGRect(x: 0, y: 0, width: 1, height: 1) : model.edits.region
      let size = Self.fit(
        CGSize(width: naturalSize.width * region.width, height: naturalSize.height * region.height),
        in: geometry.size)
      // The whole rotated image, on screen.
      let scale = CGSize(width: size.width / max(region.width, 0.0001), height: size.height / max(region.height, 0.0001))
      let layout = CanvasLayout(region: region, scale: scale)
      ZStack(alignment: .topLeading) {
        if let image {
          Image(decorative: image, scale: 1)
            .resizable()
            .interpolation(.high)
            .frame(width: scale.width, height: scale.height)
            .offset(x: -region.minX * scale.width, y: -region.minY * scale.height)
        }
        EditsOverlay(model: model, layout: layout, metrics: ImageMarks.Metrics(imageSize: size), focused: focused)
          .opacity(cropping ? 0.35 : 1)
        if cropping {
          CropOverlay(frame: layout.rect(model.cropFrame), size: size)
        }
      }
      .frame(width: size.width, height: size.height, alignment: .topLeading)
      .clipped()
      .contentShape(Rectangle())
      .gesture(drag(layout))
      .clickable()
      .scaleEffect(zoom)
      .offset(pan)
      .position(x: geometry.size.width / 2, y: geometry.size.height / 2)
    }
    .accessibilityLabel("Image to edit")
  }

  private func drag(_ layout: CanvasLayout) -> some Gesture {
    // Handles reach 12 points either side, whatever the zoom.
    let tolerance = CGSize(
      width: 12 / max(layout.scale.width, 1) / zoom, height: 12 / max(layout.scale.height, 1) / zoom)
    return DragGesture(minimumDistance: 0)
      .onChanged { value in
        model.dragChanged(
          start: layout.fraction(value.startLocation), current: layout.fraction(value.location),
          scale: layout.scale, tolerance: tolerance)
      }
      .onEnded { value in
        model.dragEnded(
          start: layout.fraction(value.startLocation), end: layout.fraction(value.location), scale: layout.scale)
      }
  }

  /// The image scaled to fit, never up past its own size.
  static func fit(_ image: CGSize, in box: CGSize) -> CGSize {
    guard image.width > 0, image.height > 0, box.width > 0, box.height > 0 else { return .zero }
    let scale = min(box.width / image.width, box.height / image.height, 1)
    return CGSize(width: image.width * scale, height: image.height * scale)
  }

  static let markColor = Color(red: ImageMarks.rgb.red, green: ImageMarks.rgb.green, blue: ImageMarks.rgb.blue)
}

/// Fractions of the rotated image to canvas points and back.
struct CanvasLayout {
  let region: CGRect
  /// The whole rotated image's size on screen.
  let scale: CGSize

  func point(_ fraction: CGPoint) -> CGPoint {
    CGPoint(x: (fraction.x - region.minX) * scale.width, y: (fraction.y - region.minY) * scale.height)
  }

  func rect(_ fraction: CGRect) -> CGRect {
    CGRect(origin: point(fraction.origin), size: CGSize(width: fraction.width * scale.width, height: fraction.height * scale.height))
  }

  func fraction(_ point: CGPoint) -> CGPoint {
    CGPoint(
      x: region.minX + point.x / max(scale.width, 0.0001), y: region.minY + point.y / max(scale.height, 0.0001))
  }
}

/// Redactions, strokes, marks and the shape being dragged out.
private struct EditsOverlay: View {
  let model: ImageEditorModel
  let layout: CanvasLayout
  let metrics: ImageMarks.Metrics
  let focused: UUID?

  var body: some View {
    let color = ImageEditorCanvas.markColor
    ZStack(alignment: .topLeading) {
      ForEach(Array(model.edits.redactions.enumerated()), id: \.offset) { _, rect in
        let frame = layout.rect(rect)
        Rectangle().fill(.black)
          .frame(width: frame.width, height: frame.height)
          .offset(x: frame.minX, y: frame.minY)
      }
      Path { path in
        for stroke in model.edits.strokes { path.addLines(stroke.points.map(layout.point)) }
      }
      .stroke(color, style: StrokeStyle(lineWidth: metrics.line, lineCap: .round, lineJoin: .round))
      ForEach(Array(model.edits.marks.enumerated()), id: \.element.id) { offset, mark in
        MarkShape(mark: mark, number: offset + 1, layout: layout, metrics: metrics, isFocused: focused == mark.id)
      }
      draft(color)
    }
    .allowsHitTesting(false)
  }

  @ViewBuilder private func draft(_ color: Color) -> some View {
    switch model.draft {
    case .rect(let rect):
      let frame = layout.rect(rect)
      if model.tool == .redact {
        Rectangle().fill(.black.opacity(0.7))
          .frame(width: frame.width, height: frame.height)
          .offset(x: frame.minX, y: frame.minY)
      } else {
        Rectangle()
          .stroke(color, style: StrokeStyle(lineWidth: metrics.line, dash: [6, 4]))
          .frame(width: frame.width, height: frame.height)
          .offset(x: frame.minX, y: frame.minY)
      }
    case .arrow(let tail, let head):
      ArrowShape(tail: layout.point(tail), head: layout.point(head), metrics: metrics, color: color)
    case .stroke(let points):
      Path { $0.addLines(points.map(layout.point)) }
        .stroke(color, style: StrokeStyle(lineWidth: metrics.line, lineCap: .round, lineJoin: .round))
    case nil:
      EmptyView()
    }
  }
}

/// A mark as it will be drawn into the image, at the canvas's scale.
private struct MarkShape: View {
  let mark: ImageMark
  let number: Int
  let layout: CanvasLayout
  let metrics: ImageMarks.Metrics
  let isFocused: Bool

  var body: some View {
    let tail = layout.point(CGPoint(x: mark.x, y: mark.y))
    let anchor = layout.point(mark.anchor)
    ZStack(alignment: .topLeading) {
      switch mark.kind {
      case .box:
        let frame = layout.rect(CGRect(x: mark.x, y: mark.y, width: mark.width, height: mark.height).standardized)
        Rectangle()
          .strokeBorder(ImageEditorCanvas.markColor, lineWidth: metrics.line)
          .frame(width: frame.width, height: frame.height)
          .offset(x: frame.minX, y: frame.minY)
      case .arrow:
        ArrowShape(
          tail: tail, head: layout.point(CGPoint(x: mark.x + mark.width, y: mark.y + mark.height)), metrics: metrics,
          color: ImageEditorCanvas.markColor)
      case .pin:
        EmptyView()
      }
      NumberBadge(number: number, radius: metrics.radius)
        .scaleEffect(isFocused ? 1.25 : 1)
        .offset(x: anchor.x - metrics.radius, y: anchor.y - metrics.radius)
    }
    .animation(.easeOut(duration: 0.12), value: isFocused)
  }
}

/// A line with a filled head, as `ImageMarks` draws it.
private struct ArrowShape: View {
  let tail: CGPoint
  let head: CGPoint
  let metrics: ImageMarks.Metrics
  let color: Color

  var body: some View {
    let wings = ArrowGeometry.wings(tail: tail, head: head, length: metrics.arrowHead)
    ZStack {
      Path { path in
        path.move(to: tail)
        path.addLine(to: wings.base)
      }
      .stroke(color, style: StrokeStyle(lineWidth: metrics.line, lineCap: .round))
      Path { path in
        path.move(to: head)
        path.addLine(to: wings.left)
        path.addLine(to: wings.right)
        path.closeSubpath()
      }
      .fill(color)
    }
  }
}

/// The whole image dimmed outside the crop frame, with its corner and edge handles.
private struct CropOverlay: View {
  let frame: CGRect
  let size: CGSize

  var body: some View {
    ZStack(alignment: .topLeading) {
      Path { path in
        path.addRect(CGRect(origin: .zero, size: size))
        path.addRect(frame)
      }
      .fill(.black.opacity(0.55), style: FillStyle(eoFill: true))
      Path { $0.addRect(frame) }
        .stroke(.white, lineWidth: 1.5)
      ForEach(Array(handles.enumerated()), id: \.offset) { _, point in
        RoundedRectangle(cornerRadius: 2)
          .fill(.white)
          .overlay(RoundedRectangle(cornerRadius: 2).strokeBorder(.black.opacity(0.3), lineWidth: 0.5))
          .frame(width: 10, height: 10)
          .offset(x: point.x - 5, y: point.y - 5)
      }
    }
    .frame(width: size.width, height: size.height, alignment: .topLeading)
    .allowsHitTesting(false)
  }

  private var handles: [CGPoint] {
    [
      CGPoint(x: frame.minX, y: frame.minY), CGPoint(x: frame.midX, y: frame.minY),
      CGPoint(x: frame.maxX, y: frame.minY), CGPoint(x: frame.maxX, y: frame.midY),
      CGPoint(x: frame.maxX, y: frame.maxY), CGPoint(x: frame.midX, y: frame.maxY),
      CGPoint(x: frame.minX, y: frame.maxY), CGPoint(x: frame.minX, y: frame.midY),
    ]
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
      .background(Circle().fill(ImageEditorCanvas.markColor))
      .overlay(Circle().strokeBorder(.white, lineWidth: max(1.5, radius * 0.14)))
  }
}
