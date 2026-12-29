import Foundation

/// How a custom widget's resolved layout fits each OS widget size, shared by
/// every renderer so the app's previews and the Home Screen agree.
extension ArgusProtocol.WidgetSize {
  /// Small to large, the order the sizes are listed and previewed in.
  public static let ordered: [Self] = [.small, .medium, .large]

  /// List rows that fit this size at most.
  public var rowCap: Int {
    switch self {
    case .small: 2
    case .medium: 3
    default: 8
    }
  }

  public var title: String {
    rawValue.prefix(1).uppercased() + rawValue.dropFirst()
  }
}

extension ArgusProtocol.WidgetView {
  /// Whether this node shows at `size`; a node without sizes shows at every one.
  public func shows(at size: ArgusProtocol.WidgetSize) -> Bool {
    sizes.map { $0.contains(size) } ?? true
  }

  /// The children that show at `size`.
  public func children(at size: ArgusProtocol.WidgetSize) -> [Self] {
    (children ?? []).filter { $0.shows(at: size) }
  }

  /// A list's rows cut to its own limit and to what `size` fits.
  public func rows(at size: ArgusProtocol.WidgetSize) -> [ArgusProtocol.WidgetRow] {
    let cap = min(limit.map { max(Int($0), 0) } ?? .max, size.rowCap)
    return Array((rows ?? []).prefix(cap))
  }

  /// The countdown's target; nil without one.
  public var countdownDate: Date? {
    date.map { Date(timeIntervalSince1970: $0 / 1000) }
  }

  /// Every countdown target in the tree, so a timeline can flip each to "Now" on time.
  public var countdownDates: [Date] {
    [countdownDate].compactMap { $0 } + (children ?? []).flatMap(\.countdownDates)
  }
}

extension Array where Element == ArgusProtocol.WidgetSize {
  /// The sizes in small-to-large order, whatever order they came in.
  public var ordered: [ArgusProtocol.WidgetSize] {
    ArgusProtocol.WidgetSize.ordered.filter(contains)
  }
}
