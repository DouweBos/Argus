import Foundation

/// A runner's monochrome mark: filled SVG paths in a view box. The wire's
/// `RunnerIcon`, made `Hashable` so runner models that carry it stay so.
public struct RunnerMark: Codable, Hashable, Sendable {
  public struct Path: Codable, Hashable, Sendable {
    public var d: String
    public var evenOdd: Bool

    public init(d: String, evenOdd: Bool) {
      self.d = d
      self.evenOdd = evenOdd
    }
  }

  public var minX: Double
  public var minY: Double
  public var width: Double
  public var height: Double
  public var paths: [Path]

  public init(minX: Double, minY: Double, width: Double, height: Double, paths: [Path]) {
    self.minX = minX
    self.minY = minY
    self.width = width
    self.height = height
    self.paths = paths
  }

  public init(_ icon: ArgusProtocol.RunnerIcon) {
    self.init(
      minX: icon.minX, minY: icon.minY, width: icon.width, height: icon.height,
      paths: icon.paths.map { Path(d: $0.d, evenOdd: $0.evenOdd) })
  }
}
