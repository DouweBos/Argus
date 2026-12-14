#if os(iOS)
  import SwiftUI
  import UIKit

  /// The canvas with the iPhone's and iPad's pinch: two fingers zoom and pan, one always draws.
  /// Zoom resets when the tool changes.
  struct ZoomingImageEditorCanvas: View {
    let model: ImageEditorModel
    let picture: ImageEditorPicture
    var focused: UUID?
    @State private var zoom: CGFloat = 1
    @State private var pan: CGSize = .zero
    @State private var pinchStart: (zoom: CGFloat, pan: CGSize, centroid: CGPoint)?

    var body: some View {
      GeometryReader { geometry in
        ImageEditorCanvas(
          model: model, image: picture.rotated, naturalSize: picture.naturalSize(rotation: model.edits.rotation),
          focused: focused, zoom: zoom, pan: pan
        )
        .gesture(
          PinchPanGesture(center: CGPoint(x: geometry.size.width / 2, y: geometry.size.height / 2)) { phase in
            pinched(phase)
          })
      }
      .onChange(of: model.tool) { _, _ in resetZoom() }
    }

    private func pinched(_ phase: PinchPanGesture.Phase) {
      switch phase {
      case .began(let centroid):
        model.cancelDrag()
        pinchStart = (zoom, pan, centroid)
      case .changed(let scale, let centroid, let center):
        guard let start = pinchStart else { return }
        let next = min(max(start.zoom * scale, 1), 8)
        // The point under the fingers at the start stays under them.
        let local = CGPoint(
          x: (start.centroid.x - center.x - start.pan.width) / start.zoom,
          y: (start.centroid.y - center.y - start.pan.height) / start.zoom)
        zoom = next
        pan = CGSize(width: centroid.x - center.x - next * local.x, height: centroid.y - center.y - next * local.y)
      case .ended:
        pinchStart = nil
        if zoom <= 1.01 { withAnimation(.easeOut(duration: 0.2)) { resetZoom() } }
      }
    }

    private func resetZoom() {
      zoom = 1
      pan = .zero
    }
  }

  /// A two-finger pinch that also pans by the fingers' centre, alongside the canvas's one-finger drag.
  struct PinchPanGesture: UIGestureRecognizerRepresentable {
    enum Phase {
      case began(CGPoint)
      case changed(scale: CGFloat, centroid: CGPoint, center: CGPoint)
      case ended
    }

    let center: CGPoint
    let action: (Phase) -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

    func makeUIGestureRecognizer(context: Context) -> UIPinchGestureRecognizer {
      let recognizer = UIPinchGestureRecognizer()
      recognizer.delegate = context.coordinator
      return recognizer
    }

    func handleUIGestureRecognizerAction(_ recognizer: UIPinchGestureRecognizer, context: Context) {
      let centroid = context.converter.localLocation
      switch recognizer.state {
      case .began: action(.began(centroid))
      case .changed:
        guard recognizer.numberOfTouches >= 2 else { return }
        action(.changed(scale: recognizer.scale, centroid: centroid, center: center))
      default: action(.ended)
      }
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
      func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
      ) -> Bool { true }
    }
  }
#endif

#if os(iOS)
  extension View {
    /// The image editor for `item`: the Mac's sheet in a regular-width window (an iPad), the full-screen
    /// editor in a compact one (an iPhone, or an iPad in Slide Over).
    func imageEditor(item: Binding<PendingImage?>, save: @escaping (ImageEdits, UUID) -> Void) -> some View {
      modifier(ImageEditorPresentation(item: item, save: save))
    }
  }

  private struct ImageEditorPresentation: ViewModifier {
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Binding var item: PendingImage?
    let save: (ImageEdits, UUID) -> Void

    func body(content: Content) -> some View {
      let regular = sizeClass == .regular
      content
        .fullScreenCover(item: regular ? .constant(nil) : $item) { image in
          PhoneImageEditor(image: image) { save($0, image.id) }
        }
        .argusSheet(item: regular ? $item : .constant(nil)) { image in
          ImageEditorSheet(image: image) { save($0, image.id) }
            .presentationSizing(.page)
        }
    }
  }
#endif
