import SwiftUI

/// A table whose columns are as wide as their content: short columns keep their natural width,
/// long ones share what's left, and spare room is spread across them all. Cells are top-aligned.
/// Scrolls sideways only when even the narrowest fit is wider than the space.
public struct ContentSizedTable<Cell: View>: View {
  @Environment(\.theme) private var theme
  let rows: Int
  let columns: Int
  let cell: (_ row: Int, _ column: Int) -> Cell
  @State private var available: CGFloat?

  /// `rows` counts the header; `cell` answers every row and column, an empty cell for a short row.
  public init(rows: Int, columns: Int, @ViewBuilder cell: @escaping (_ row: Int, _ column: Int) -> Cell) {
    self.rows = rows
    self.columns = columns
    self.cell = cell
  }

  public var body: some View {
    let layout = ContentTableLayout(columns: max(columns, 1), available: available)
    ScrollView(.horizontal, showsIndicators: false) {
      layout {
        ForEach(0..<rows * columns, id: \.self) { index in
          let row = index / columns
          cell(row, index % columns)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .overlay(alignment: .bottom) {
              if row < rows - 1 { Rectangle().fill(theme.borderSubtle).frame(height: 1) }
            }
        }
      }
    }
    .onGeometryChange(for: CGFloat.self, of: { $0.size.width }) { available = $0 }
  }
}

/// How wide each column gets, from each one's natural (unwrapped) width.
public enum TableColumnWidths {
  /// Narrower than this, a column only wraps into slivers; the table scrolls instead.
  public static let floor: CGFloat = 90
  /// Before the space is known, so the first pass isn't one line per cell.
  static let provisionalCap: CGFloat = 320

  /// Every column starts at its floor; the rest goes to the columns still short of their natural width,
  /// by the square root of that width, so a prose column outgrows a path column without starving it.
  /// Width left once every column fits is spread by natural width, so the table fills the space.
  public static func fit(natural: [CGFloat], available: CGFloat?) -> [CGFloat] {
    guard let available else { return natural.map { min($0, provisionalCap) } }
    var widths = natural.map { min($0, floor) }
    var left = available - widths.reduce(0, +)
    var open = Set(natural.indices.filter { natural[$0] > widths[$0] })
    while left > 0.5, !open.isEmpty {
      let weight = open.reduce(0) { $0 + natural[$1].squareRoot() }
      var spent: CGFloat = 0
      var filled = false
      for i in open {
        let share = left * natural[i].squareRoot() / weight
        let need = natural[i] - widths[i]
        if need <= share {
          widths[i] = natural[i]
          spent += need
          open.remove(i)
          filled = true
        }
      }
      if !filled {
        for i in open { widths[i] += left * natural[i].squareRoot() / weight }
        return widths
      }
      left -= spent
    }
    let total = natural.reduce(0, +)
    if left > 0, total > 0 {
      for i in widths.indices { widths[i] += left * natural[i] / total }
    }
    return widths
  }
}

/// Lays cells out row by row at `TableColumnWidths`; a row is as tall as its tallest cell.
private struct ContentTableLayout: SwiftUI.Layout {
  let columns: Int
  /// The width the table may fill: a horizontal ScrollView proposes none, so it's measured outside.
  let available: CGFloat?

  struct Cache {
    var natural: [CGFloat]
  }

  func makeCache(subviews: Subviews) -> Cache {
    var natural = Array(repeating: CGFloat(0), count: columns)
    for (index, subview) in subviews.enumerated() {
      natural[index % columns] = max(natural[index % columns], ceil(subview.sizeThatFits(.unspecified).width))
    }
    return Cache(natural: natural)
  }

  func updateCache(_ cache: inout Cache, subviews: Subviews) {
    cache = makeCache(subviews: subviews)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
    let widths = TableColumnWidths.fit(natural: cache.natural, available: available ?? proposal.width)
    let heights = rowHeights(subviews, widths)
    return CGSize(width: widths.reduce(0, +), height: heights.reduce(0, +))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
    let widths = TableColumnWidths.fit(natural: cache.natural, available: available ?? proposal.width)
    let heights = rowHeights(subviews, widths)
    var y = bounds.minY
    for (row, height) in heights.enumerated() {
      var x = bounds.minX
      for column in 0..<columns {
        let index = row * columns + column
        guard index < subviews.count else { break }
        subviews[index].place(
          at: CGPoint(x: x, y: y), anchor: .topLeading,
          proposal: ProposedViewSize(width: widths[column], height: height))
        x += widths[column]
      }
      y += height
    }
  }

  private func rowHeights(_ subviews: Subviews, _ widths: [CGFloat]) -> [CGFloat] {
    stride(from: 0, to: subviews.count, by: columns).map { start in
      (start..<min(start + columns, subviews.count)).reduce(0) { tallest, index in
        let size = subviews[index].sizeThatFits(ProposedViewSize(width: widths[index - start], height: nil))
        return max(tallest, ceil(size.height))
      }
    }
  }
}
