import SwiftUI

/// SVG path data (`d`) as a SwiftUI `Path`, every command arcs included.
/// Nil when the data is malformed.
enum SVGPathData {
  static func path(_ d: String) -> Path? {
    var scanner = Scanner(Array(d.utf8))
    var path = Path()
    var current = CGPoint.zero
    var start = CGPoint.zero
    var lastCubic: CGPoint?
    var lastQuad: CGPoint?
    var command: UInt8?

    while true {
      if let next = scanner.command() {
        command = next
      } else if let previous = command, previous != UInt8(ascii: "Z"), previous != UInt8(ascii: "z"),
        scanner.hasNumber()
      {
        // A repeated moveto is a lineto.
        if previous == UInt8(ascii: "M") { command = UInt8(ascii: "L") }
        if previous == UInt8(ascii: "m") { command = UInt8(ascii: "l") }
      } else {
        break
      }
      guard let cmd = command else { return nil }
      let relative = cmd >= UInt8(ascii: "a")
      let origin = relative ? current : .zero
      func point() -> CGPoint? {
        guard let x = scanner.number(), let y = scanner.number() else { return nil }
        return CGPoint(x: origin.x + x, y: origin.y + y)
      }
      var cubic: CGPoint?
      var quad: CGPoint?

      switch cmd | 0x20 {
      case UInt8(ascii: "m"):
        guard let p = point() else { return nil }
        path.move(to: p)
        current = p
        start = p
      case UInt8(ascii: "l"):
        guard let p = point() else { return nil }
        path.addLine(to: p)
        current = p
      case UInt8(ascii: "h"):
        guard let x = scanner.number() else { return nil }
        current = CGPoint(x: origin.x + x, y: current.y)
        path.addLine(to: current)
      case UInt8(ascii: "v"):
        guard let y = scanner.number() else { return nil }
        current = CGPoint(x: current.x, y: origin.y + y)
        path.addLine(to: current)
      case UInt8(ascii: "c"):
        guard let c1 = point(), let c2 = point(), let p = point() else { return nil }
        path.addCurve(to: p, control1: c1, control2: c2)
        cubic = c2
        current = p
      case UInt8(ascii: "s"):
        guard let c2 = point(), let p = point() else { return nil }
        let c1 = lastCubic.map { reflect($0, about: current) } ?? current
        path.addCurve(to: p, control1: c1, control2: c2)
        cubic = c2
        current = p
      case UInt8(ascii: "q"):
        guard let c = point(), let p = point() else { return nil }
        path.addQuadCurve(to: p, control: c)
        quad = c
        current = p
      case UInt8(ascii: "t"):
        guard let p = point() else { return nil }
        let c = lastQuad.map { reflect($0, about: current) } ?? current
        path.addQuadCurve(to: p, control: c)
        quad = c
        current = p
      case UInt8(ascii: "a"):
        guard let rx = scanner.number(), let ry = scanner.number(), let angle = scanner.number(),
          let large = scanner.flag(), let sweep = scanner.flag(), let p = point()
        else { return nil }
        addArc(&path, from: current, to: p, rx: rx, ry: ry, angle: angle, large: large, sweep: sweep)
        current = p
      case UInt8(ascii: "z"):
        path.closeSubpath()
        current = start
      default:
        return nil
      }
      lastCubic = cubic
      lastQuad = quad
    }
    return path
  }

  private static func reflect(_ p: CGPoint, about c: CGPoint) -> CGPoint {
    CGPoint(x: 2 * c.x - p.x, y: 2 * c.y - p.y)
  }

  /// An elliptical arc as cubic Béziers (SVG 1.1, appendix F.6.5).
  static func addArc(
    _ path: inout Path, from p0: CGPoint, to p: CGPoint, rx: CGFloat, ry: CGFloat, angle: CGFloat,
    large: Bool, sweep: Bool
  ) {
    guard p0 != p else { return }
    var rx = abs(rx)
    var ry = abs(ry)
    guard rx > 0, ry > 0 else {
      path.addLine(to: p)
      return
    }
    let phi = angle * .pi / 180
    let cosPhi = cos(phi)
    let sinPhi = sin(phi)
    let dx = (p0.x - p.x) / 2
    let dy = (p0.y - p.y) / 2
    let x1 = cosPhi * dx + sinPhi * dy
    let y1 = -sinPhi * dx + cosPhi * dy
    let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
    if lambda > 1 {
      rx *= lambda.squareRoot()
      ry *= lambda.squareRoot()
    }
    let num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
    let den = rx * rx * y1 * y1 + ry * ry * x1 * x1
    var coef = den == 0 ? 0 : max(0, num / den).squareRoot()
    if large == sweep { coef = -coef }
    let cxp = coef * rx * y1 / ry
    let cyp = -coef * ry * x1 / rx
    let cx = cosPhi * cxp - sinPhi * cyp + (p0.x + p.x) / 2
    let cy = sinPhi * cxp + cosPhi * cyp + (p0.y + p.y) / 2

    func between(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
      atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    }
    let theta = between(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry)
    var delta = between((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry)
    if !sweep, delta > 0 { delta -= 2 * .pi } else if sweep, delta < 0 { delta += 2 * .pi }

    func onEllipse(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
      CGPoint(x: cx + rx * x * cosPhi - ry * y * sinPhi, y: cy + rx * x * sinPhi + ry * y * cosPhi)
    }
    let segments = max(1, Int((abs(delta) / (.pi / 2)).rounded(.up)))
    let step = delta / CGFloat(segments)
    let k = 4 / 3 * tan(step / 4)
    var t = theta
    for i in 0..<segments {
      let (c1, s1, c2, s2) = (cos(t), sin(t), cos(t + step), sin(t + step))
      let end = i == segments - 1 ? p : onEllipse(c2, s2)
      path.addCurve(
        to: end, control1: onEllipse(c1 - k * s1, s1 + k * c1), control2: onEllipse(c2 + k * s2, s2 - k * c2))
      t += step
    }
  }

  private struct Scanner {
    let bytes: [UInt8]
    var index = 0

    init(_ bytes: [UInt8]) { self.bytes = bytes }

    private var peek: UInt8? { index < bytes.count ? bytes[index] : nil }
    private static func isDigit(_ c: UInt8) -> Bool { c >= 48 && c <= 57 }

    mutating func skipSeparators() {
      while let c = peek, c == 32 || c == 9 || c == 10 || c == 13 || c == 44 { index += 1 }
    }

    mutating func command() -> UInt8? {
      skipSeparators()
      guard let c = peek, (c | 0x20) >= UInt8(ascii: "a"), (c | 0x20) <= UInt8(ascii: "z"),
        c != UInt8(ascii: "e"), c != UInt8(ascii: "E")
      else { return nil }
      index += 1
      return c
    }

    mutating func hasNumber() -> Bool {
      skipSeparators()
      guard let c = peek else { return false }
      return Self.isDigit(c) || c == 46 || c == 45 || c == 43
    }

    mutating func number() -> CGFloat? {
      skipSeparators()
      let begin = index
      if let c = peek, c == 43 || c == 45 { index += 1 }
      var digits = false
      while let c = peek, Self.isDigit(c) {
        index += 1
        digits = true
      }
      if peek == 46 {
        index += 1
        while let c = peek, Self.isDigit(c) {
          index += 1
          digits = true
        }
      }
      guard digits else {
        index = begin
        return nil
      }
      if let c = peek, c == 101 || c == 69 {
        var j = index + 1
        if j < bytes.count, bytes[j] == 43 || bytes[j] == 45 { j += 1 }
        if j < bytes.count, Self.isDigit(bytes[j]) {
          index = j
          while let c = peek, Self.isDigit(c) { index += 1 }
        }
      }
      return Double(String(decoding: bytes[begin..<index], as: UTF8.self)).map { CGFloat($0) }
    }

    /// Arc flags are one digit and may run into the next number (`a1 1 0 011 1`).
    mutating func flag() -> Bool? {
      skipSeparators()
      guard let c = peek, c == 48 || c == 49 else { return nil }
      index += 1
      return c == 49
    }
  }
}
