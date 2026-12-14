import CoreGraphics
import Foundation
import Observation

/// Hooks the apps set for what they count.
public enum ImageEditor {
  /// An edited image went out with a message; `isFrame` for a grabbed video frame.
  @MainActor public static var onSend: ((ImageEdits, _ isFrame: Bool) -> Void)?
}

/// The image editor's state: its edits, the tool, undo and the gesture in progress.
/// Every point is a fraction of the rotated, uncropped image; the view converts.
@MainActor
@Observable
public final class ImageEditorModel {
  public enum Tool: String, CaseIterable, Identifiable, Sendable {
    case crop, pin, box, arrow, draw, redact

    public var id: String { rawValue }

    public var label: String {
      switch self {
      case .crop: "Crop"
      case .pin: "Pin"
      case .box: "Box"
      case .arrow: "Arrow"
      case .draw: "Draw"
      case .redact: "Redact"
      }
    }

    public var icon: String {
      switch self {
      case .crop: Icon.crop
      case .pin: Icon.markPin
      case .box: Icon.markBox
      case .arrow: Icon.markArrow
      case .draw: Icon.markDraw
      case .redact: Icon.markRedact
      }
    }

    /// The desktop's key for it.
    public var key: Character {
      switch self {
      case .crop: "c"
      case .pin: "p"
      case .box: "b"
      case .arrow: "a"
      case .draw: "d"
      case .redact: "r"
      }
    }

    public var hint: String {
      switch self {
      case .crop: "Drag the frame's handles, or drag inside it to move it"
      case .pin: "Click the image to drop a pin"
      case .box: "Drag across the image to draw a box"
      case .arrow: "Drag from where the arrow starts to where it points"
      case .draw: "Drag to draw freehand"
      case .redact: "Drag across what the agent shouldn't see"
      }
    }

    public var phoneHint: String {
      switch self {
      case .pin: "Tap the image to drop a pin"
      default: hint
      }
    }
  }

  public enum Aspect: String, CaseIterable, Identifiable, Sendable {
    case free, original, square, wide, standard

    public var id: String { rawValue }

    public var label: String {
      switch self {
      case .free: "Free"
      case .original: "Original"
      case .square: "1:1"
      case .wide: "16:9"
      case .standard: "4:3"
      }
    }

    /// Width over height, in pixels; nil for Free.
    func ratio(original size: CGSize) -> Double? {
      switch self {
      case .free: nil
      case .original: size.height > 0 ? size.width / size.height : nil
      case .square: 1
      case .wide: 16.0 / 9
      case .standard: 4.0 / 3
      }
    }
  }

  /// What the user is dragging out.
  public enum Draft: Equatable {
    case rect(CGRect)
    case arrow(tail: CGPoint, head: CGPoint)
    case stroke([CGPoint])
  }

  public enum CropHandle: CaseIterable, Sendable {
    case topLeft, top, topRight, right, bottomRight, bottom, bottomLeft, left, move, new
  }

  public private(set) var edits: ImageEdits
  public var tool: Tool
  public private(set) var aspect: Aspect = .free
  public private(set) var draft: Draft?
  /// The crop frame while it is dragged.
  public private(set) var liveCrop: CGRect?
  /// The mark just added, for the view to focus its note.
  public private(set) var added: UUID?
  private(set) var undoStack: [ImageEdits] = []
  private(set) var redoStack: [ImageEdits] = []
  private var cropDrag: (handle: CropHandle, start: CGRect, lastValid: CGRect)?
  /// A pinch took over the drag in progress: ignore it to its end.
  private var dragCancelled = false
  /// The image's pixel size before rotation.
  public let imageSize: CGSize

  /// Below this, on the sent image, a crop snaps back.
  static let minCropPixels: CGFloat = 16
  /// Below this, on screen, a drag is a slip rather than a mark.
  static let minDragPoints: CGFloat = 6

  public init(edits: ImageEdits = ImageEdits(), imageSize: CGSize, tool: Tool = .pin) {
    self.edits = edits
    self.imageSize = imageSize
    self.tool = tool
  }

  /// The rotated image's pixel size.
  public var pixelSize: CGSize { edits.rotatedSize(imageSize) }
  public var canUndo: Bool { !undoStack.isEmpty }
  public var canRedo: Bool { !redoStack.isEmpty }
  public var cropFrame: CGRect { liveCrop ?? edits.region }

  /// The footer's line: the cut-marks warning, or the tool's hint.
  public var warning: String? {
    let count = edits.marksOutsideCrop.count
    guard count > 0 else { return nil }
    return count == 1 ? "1 mark is outside the crop" : "\(count) marks are outside the crop"
  }

  /// What Done keeps: marks the crop cut off are dropped.
  public var finished: ImageEdits {
    var edits = edits
    edits.marks = edits.visibleMarks
    return edits
  }

  // MARK: Edits

  private func commit(_ change: (inout ImageEdits) -> Void) {
    var next = edits
    change(&next)
    guard next != edits else { return }
    undoStack.append(edits)
    redoStack = []
    edits = next
  }

  /// Notes are typed outside undo (a note keeps its own text undo), so they carry across it.
  public func undo() {
    guard let previous = undoStack.popLast() else { return }
    redoStack.append(edits)
    edits = carryingNotes(into: previous)
  }

  public func redo() {
    guard let next = redoStack.popLast() else { return }
    undoStack.append(edits)
    edits = carryingNotes(into: next)
  }

  private func carryingNotes(into target: ImageEdits) -> ImageEdits {
    var target = target
    let notes = Dictionary(edits.marks.map { ($0.id, $0.note) }, uniquingKeysWith: { a, _ in a })
    for index in target.marks.indices {
      if let note = notes[target.marks[index].id] { target.marks[index].note = note }
    }
    return target
  }

  public func rotateLeft() {
    commit { $0.rotateLeft() }
  }

  public func clearAll() {
    commit { $0 = ImageEdits() }
  }

  public func removeMark(_ id: UUID) {
    commit { $0.marks.removeAll { $0.id == id } }
  }

  public func setNote(_ note: String, for id: UUID) {
    guard let index = edits.marks.firstIndex(where: { $0.id == id }) else { return }
    edits.marks[index].note = note
  }

  // MARK: Crop

  public func setAspect(_ aspect: Aspect) {
    self.aspect = aspect
    guard let ratio = fractionRatio else { return }
    let fitted = Self.fit(ratio: ratio, in: edits.region)
    commit { $0.crop = Self.isWhole(fitted) ? nil : fitted }
  }

  public func resetCrop() {
    aspect = .free
    commit { $0.crop = nil }
  }

  /// Return in the Crop tool: the crop stands, and marking resumes.
  public func applyCrop() {
    tool = .pin
  }

  /// The aspect as width over height in fractions of the rotated image.
  private var fractionRatio: Double? {
    let size = pixelSize
    guard let ratio = aspect.ratio(original: size), size.width > 0 else { return nil }
    return ratio * size.height / size.width
  }

  /// Which part of the frame a point grabs; `tolerance` is how far, in fractions, a handle reaches.
  public func handle(at point: CGPoint, tolerance: CGSize) -> CropHandle {
    let frame = cropFrame
    let nearLeft = abs(point.x - frame.minX) <= tolerance.width
    let nearRight = abs(point.x - frame.maxX) <= tolerance.width
    let nearTop = abs(point.y - frame.minY) <= tolerance.height
    let nearBottom = abs(point.y - frame.maxY) <= tolerance.height
    let withinX = point.x >= frame.minX - tolerance.width && point.x <= frame.maxX + tolerance.width
    let withinY = point.y >= frame.minY - tolerance.height && point.y <= frame.maxY + tolerance.height
    switch (nearLeft, nearRight, nearTop, nearBottom) {
    case (true, _, true, _): return .topLeft
    case (_, true, true, _): return .topRight
    case (true, _, _, true): return .bottomLeft
    case (_, true, _, true): return .bottomRight
    case (true, _, _, _) where withinY: return .left
    case (_, true, _, _) where withinY: return .right
    case (_, _, true, _) where withinX: return .top
    case (_, _, _, true) where withinX: return .bottom
    default: return frame.contains(point) ? .move : .new
    }
  }

  // MARK: Gestures

  /// `start` and `current` are fractions; `scale` is the whole rotated image's size on screen, in points.
  public func dragChanged(start: CGPoint, current: CGPoint, scale: CGSize, tolerance: CGSize) {
    guard !dragCancelled else { return }
    switch tool {
    case .crop:
      if cropDrag == nil {
        let frame = cropFrame
        cropDrag = (handle(at: start, tolerance: tolerance), frame, frame)
      }
      guard let drag = cropDrag else { return }
      let rect = Self.resize(drag.start, handle: drag.handle, from: start, to: current, ratio: fractionRatio)
      liveCrop = rect
      if isValidCrop(rect) { cropDrag?.lastValid = rect }
    case .pin:
      break
    case .box, .redact:
      draft = .rect(Self.rect(clamp(start), clamp(current)))
    case .arrow:
      draft = .arrow(tail: clamp(start), head: clamp(current))
    case .draw:
      let point = clamp(current)
      if case .stroke(var points) = draft {
        // Thinned to a point per screen pixel or so.
        if let last = points.last, Self.distance(last, point, scale) < 1 { return }
        points.append(point)
        draft = .stroke(points)
      } else {
        draft = .stroke([clamp(start), point])
      }
    }
  }

  public func dragEnded(start: CGPoint, end: CGPoint, scale: CGSize) {
    guard !dragCancelled else {
      dragCancelled = false
      return
    }
    defer {
      draft = nil
      liveCrop = nil
      cropDrag = nil
    }
    switch tool {
    case .crop:
      guard let drag = cropDrag, let live = liveCrop else { return }
      let rect = isValidCrop(live) ? live : drag.lastValid
      commit { $0.crop = Self.isWhole(rect) ? nil : rect }
    case .pin:
      add(ImageMark(kind: .pin, x: clamp(end).x, y: clamp(end).y))
    case .box, .redact:
      let rect = Self.rect(clamp(start), clamp(end))
      guard rect.width * scale.width >= Self.minDragPoints, rect.height * scale.height >= Self.minDragPoints
      else { return }
      if tool == .box {
        add(ImageMark(kind: .box, x: rect.minX, y: rect.minY, width: rect.width, height: rect.height))
      } else {
        commit { $0.redactions.append(rect) }
      }
    case .arrow:
      let tail = clamp(start)
      let head = clamp(end)
      guard Self.distance(tail, head, scale) >= Self.minDragPoints else { return }
      add(ImageMark(kind: .arrow, x: tail.x, y: tail.y, width: head.x - tail.x, height: head.y - tail.y))
    case .draw:
      guard case .stroke(let points) = draft, let first = points.first else { return }
      let reach = points.map { Self.distance(first, $0, scale) }.max() ?? 0
      guard reach >= Self.minDragPoints else { return }
      commit { $0.strokes.append(ImageStroke(points: points)) }
    }
  }

  /// A second finger landed: the drag in progress was the start of a pinch, not an edit.
  public func cancelDrag() {
    dragCancelled = true
    draft = nil
    liveCrop = nil
    cropDrag = nil
  }

  private func add(_ mark: ImageMark) {
    commit { $0.marks.append(mark) }
    added = mark.id
  }

  /// Drawing stays inside what is shown: the crop.
  private func clamp(_ point: CGPoint) -> CGPoint {
    let region = edits.region
    return CGPoint(x: min(max(point.x, region.minX), region.maxX), y: min(max(point.y, region.minY), region.maxY))
  }

  private func isValidCrop(_ rect: CGRect) -> Bool {
    rect.width * pixelSize.width >= Self.minCropPixels && rect.height * pixelSize.height >= Self.minCropPixels
  }

  // MARK: Geometry

  static func rect(_ a: CGPoint, _ b: CGPoint) -> CGRect {
    CGRect(x: min(a.x, b.x), y: min(a.y, b.y), width: abs(a.x - b.x), height: abs(a.y - b.y))
  }

  private static func distance(_ a: CGPoint, _ b: CGPoint, _ scale: CGSize) -> CGFloat {
    hypot((a.x - b.x) * scale.width, (a.y - b.y) * scale.height)
  }

  static func isWhole(_ rect: CGRect) -> Bool {
    rect.minX <= 1e-6 && rect.minY <= 1e-6 && rect.maxX >= 1 - 1e-6 && rect.maxY >= 1 - 1e-6
  }

  /// The largest rect of `ratio` (width over height, in fractions) centred in `rect`.
  static func fit(ratio: Double, in rect: CGRect) -> CGRect {
    var width = rect.width
    var height = width / ratio
    if height > rect.height {
      height = rect.height
      width = height * ratio
    }
    return CGRect(x: rect.midX - width / 2, y: rect.midY - height / 2, width: width, height: height)
  }

  /// The crop frame after dragging `handle` from `start` to `current`, inside the image, keeping `ratio` if set.
  static func resize(
    _ rect: CGRect, handle: CropHandle, from start: CGPoint, to current: CGPoint, ratio: Double?
  ) -> CGRect {
    let unit = { (value: CGFloat) in min(max(value, 0), 1) }
    let dx = current.x - start.x
    let dy = current.y - start.y
    switch handle {
    case .move:
      let x = min(max(rect.minX + dx, 0), 1 - rect.width)
      let y = min(max(rect.minY + dy, 0), 1 - rect.height)
      return CGRect(x: x, y: y, width: rect.width, height: rect.height)
    case .new:
      return corner(anchor: start, moving: CGPoint(x: unit(current.x), y: unit(current.y)), ratio: ratio)
    case .topLeft, .topRight, .bottomLeft, .bottomRight:
      let left = handle == .topLeft || handle == .bottomLeft
      let top = handle == .topLeft || handle == .topRight
      let anchor = CGPoint(x: left ? rect.maxX : rect.minX, y: top ? rect.maxY : rect.minY)
      let grabbed = CGPoint(x: left ? rect.minX : rect.maxX, y: top ? rect.minY : rect.maxY)
      let moving = CGPoint(x: unit(grabbed.x + dx), y: unit(grabbed.y + dy))
      return corner(anchor: anchor, moving: moving, ratio: ratio)
    case .left, .right:
      let edge = handle == .left ? rect.minX + dx : rect.maxX + dx
      let minX = handle == .left ? unit(min(edge, rect.maxX)) : rect.minX
      let maxX = handle == .right ? unit(max(edge, rect.minX)) : rect.maxX
      var width = maxX - minX
      guard let ratio else { return CGRect(x: minX, y: rect.minY, width: width, height: rect.height) }
      var height = width / ratio
      if height > 1 {
        height = 1
        width = height * ratio
      }
      let x = handle == .left ? maxX - width : minX
      return CGRect(x: x, y: min(max(rect.midY - height / 2, 0), 1 - height), width: width, height: height)
    case .top, .bottom:
      let edge = handle == .top ? rect.minY + dy : rect.maxY + dy
      let minY = handle == .top ? unit(min(edge, rect.maxY)) : rect.minY
      let maxY = handle == .bottom ? unit(max(edge, rect.minY)) : rect.maxY
      var height = maxY - minY
      guard let ratio else { return CGRect(x: rect.minX, y: minY, width: rect.width, height: height) }
      var width = height * ratio
      if width > 1 {
        width = 1
        height = width / ratio
      }
      let y = handle == .top ? maxY - height : minY
      return CGRect(x: min(max(rect.midX - width / 2, 0), 1 - width), y: y, width: width, height: height)
    }
  }

  /// A rect from a fixed corner to a dragged one, kept to `ratio` and inside the image.
  private static func corner(anchor: CGPoint, moving: CGPoint, ratio: Double?) -> CGRect {
    let dx = moving.x - anchor.x
    let dy = moving.y - anchor.y
    var width = abs(dx)
    var height = abs(dy)
    if let ratio {
      if width / ratio >= height { height = width / ratio } else { width = height * ratio }
      let room = CGSize(width: dx >= 0 ? 1 - anchor.x : anchor.x, height: dy >= 0 ? 1 - anchor.y : anchor.y)
      let shrink = min(1, width > 0 ? room.width / width : 1, height > 0 ? room.height / height : 1)
      width *= shrink
      height *= shrink
    }
    return CGRect(
      x: dx >= 0 ? anchor.x : anchor.x - width, y: dy >= 0 ? anchor.y : anchor.y - height, width: width,
      height: height)
  }
}
