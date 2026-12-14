import CoreGraphics
import Foundation

/// A numbered pin, box or arrow drawn on an attached image, with a note for the agent.
/// Coordinates are fractions of the rotated, uncropped image (0…1, top-left origin);
/// an arrow's tail is `x, y` and its head `x + width, y + height`.
public struct ImageMark: Identifiable, Hashable, Sendable, Codable {
  public enum Kind: String, Sendable, Codable, CaseIterable {
    case pin
    case box
    case arrow

    public var label: String {
      switch self {
      case .pin: "Pin"
      case .box: "Box"
      case .arrow: "Arrow"
      }
    }
  }

  public var id: UUID
  public var kind: Kind
  public var x: Double
  public var y: Double
  /// Zero for a pin; may be negative for an arrow.
  public var width: Double
  public var height: Double
  public var note: String

  public init(
    id: UUID = UUID(), kind: Kind, x: Double, y: Double, width: Double = 0, height: Double = 0, note: String = ""
  ) {
    self.id = id
    self.kind = kind
    self.x = x
    self.y = y
    self.width = width
    self.height = height
    self.note = note
  }

  var trimmedNote: String { note.trimmingCharacters(in: .whitespacesAndNewlines) }

  /// Where its number is drawn: the pin, the box's top-left, the arrow's tail.
  public var anchor: CGPoint {
    kind == .box ? CGPoint(x: min(x, x + width), y: min(y, y + height)) : CGPoint(x: x, y: y)
  }
}

/// A freehand line, as fractions of the rotated, uncropped image.
public struct ImageStroke: Identifiable, Hashable, Sendable, Codable {
  public var id: UUID
  public var points: [CGPoint]

  public init(id: UUID = UUID(), points: [CGPoint]) {
    self.id = id
    self.points = points
  }
}

/// One image's edits, kept apart from its bytes so the editor can reopen them; applied only on send.
public struct ImageEdits: Hashable, Sendable, Codable {
  public enum Kind: String, Sendable, CaseIterable {
    case rotate, crop, pin, box, arrow, stroke, redact
  }

  /// Quarter turns counter-clockwise: 0, 90, 180 or 270.
  public var rotation: Int
  /// Nil: the whole image.
  public var crop: CGRect?
  public var marks: [ImageMark]
  public var strokes: [ImageStroke]
  public var redactions: [CGRect]

  public init(
    rotation: Int = 0, crop: CGRect? = nil, marks: [ImageMark] = [], strokes: [ImageStroke] = [],
    redactions: [CGRect] = []
  ) {
    self.rotation = rotation
    self.crop = crop
    self.marks = marks
    self.strokes = strokes
    self.redactions = redactions
  }

  public var isEmpty: Bool { self == ImageEdits() }

  /// What was used, for telemetry: kinds only, never where or what.
  public var kinds: Set<Kind> {
    var kinds: Set<Kind> = []
    if rotation != 0 { kinds.insert(.rotate) }
    if crop != nil { kinds.insert(.crop) }
    for mark in marks {
      switch mark.kind {
      case .pin: kinds.insert(.pin)
      case .box: kinds.insert(.box)
      case .arrow: kinds.insert(.arrow)
      }
    }
    if !strokes.isEmpty { kinds.insert(.stroke) }
    if !redactions.isEmpty { kinds.insert(.redact) }
    return kinds
  }

  /// The region that is sent, as fractions of the rotated image.
  public var region: CGRect { crop ?? CGRect(x: 0, y: 0, width: 1, height: 1) }

  /// Marks whose number falls outside the crop; dropped on Done.
  public var marksOutsideCrop: [ImageMark] {
    guard let crop else { return [] }
    return marks.filter { !Self.contains(crop, $0.anchor) }
  }

  /// The marks that are sent, numbered in this order.
  public var visibleMarks: [ImageMark] {
    guard let crop else { return marks }
    return marks.filter { Self.contains(crop, $0.anchor) }
  }

  /// Inclusive of the far edges, so a pin on the image's border still counts.
  private static func contains(_ rect: CGRect, _ point: CGPoint) -> Bool {
    point.x >= rect.minX - 1e-9 && point.x <= rect.maxX + 1e-9 && point.y >= rect.minY - 1e-9
      && point.y <= rect.maxY + 1e-9
  }

  // MARK: Rotation

  /// A quarter turn counter-clockwise, carrying the crop, marks, strokes and redactions with it.
  public mutating func rotateLeft() {
    rotation = (rotation + 90) % 360
    crop = crop.map(Self.rotateLeft)
    redactions = redactions.map(Self.rotateLeft)
    strokes = strokes.map { ImageStroke(id: $0.id, points: $0.points.map(Self.rotateLeft)) }
    marks = marks.map { mark in
      var mark = mark
      switch mark.kind {
      case .pin:
        let point = Self.rotateLeft(CGPoint(x: mark.x, y: mark.y))
        mark.x = point.x
        mark.y = point.y
      case .box:
        let rect = Self.rotateLeft(CGRect(x: mark.x, y: mark.y, width: mark.width, height: mark.height))
        (mark.x, mark.y, mark.width, mark.height) = (rect.minX, rect.minY, rect.width, rect.height)
      case .arrow:
        let tail = Self.rotateLeft(CGPoint(x: mark.x, y: mark.y))
        let head = Self.rotateLeft(CGPoint(x: mark.x + mark.width, y: mark.y + mark.height))
        (mark.x, mark.y, mark.width, mark.height) = (tail.x, tail.y, head.x - tail.x, head.y - tail.y)
      }
      return mark
    }
  }

  /// The top-right corner turns to the top-left.
  static func rotateLeft(_ point: CGPoint) -> CGPoint {
    CGPoint(x: point.y, y: 1 - point.x)
  }

  static func rotateLeft(_ rect: CGRect) -> CGRect {
    CGRect(x: rect.minY, y: 1 - rect.maxX, width: rect.height, height: rect.width)
  }

  /// The image's size once rotated.
  public func rotatedSize(_ size: CGSize) -> CGSize {
    rotation % 180 == 0 ? size : CGSize(width: size.height, height: size.width)
  }

  // MARK: Codable

  private enum CodingKeys: String, CodingKey {
    case rotation, crop, marks, strokes, redactions
  }

  /// Drafts from before the editor kept a bare list of marks per image.
  public init(from decoder: Decoder) throws {
    if let marks = try? decoder.singleValueContainer().decode([ImageMark].self) {
      self.init(marks: marks)
      return
    }
    let container = try decoder.container(keyedBy: CodingKeys.self)
    self.init(
      rotation: try container.decodeIfPresent(Int.self, forKey: .rotation) ?? 0,
      crop: try container.decodeIfPresent(CGRect.self, forKey: .crop),
      marks: try container.decodeIfPresent([ImageMark].self, forKey: .marks) ?? [],
      strokes: try container.decodeIfPresent([ImageStroke].self, forKey: .strokes) ?? [],
      redactions: try container.decodeIfPresent([CGRect].self, forKey: .redactions) ?? [])
  }

  public func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(rotation, forKey: .rotation)
    try container.encodeIfPresent(crop, forKey: .crop)
    try container.encode(marks, forKey: .marks)
    try container.encode(strokes, forKey: .strokes)
    try container.encode(redactions, forKey: .redactions)
  }
}
