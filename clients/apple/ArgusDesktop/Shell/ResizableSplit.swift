import ArgusUI
import SwiftUI

/// Two panes with a draggable divider, side by side or stacked. One pane is
/// pinned at the size the caller keeps and the other takes the rest. Unlike
/// `HSplitView` / `VSplitView`, the pinned pane gives way when the window
/// shrinks rather than pushing past it. The axis can change without the panes
/// being rebuilt (one `AnyLayout`), so their state — a terminal's scrollback,
/// a list's scroll — survives it.
struct ResizableSplit<First: View, Second: View>: View {
  enum Pinned { case first, second }

  let axis: Axis
  let pinned: Pinned
  let pinnedMin: CGFloat
  let pinnedMax: CGFloat
  /// The other pane's minimum.
  let otherMin: CGFloat
  /// False hides the pinned pane and its divider; its size is kept for when it's back.
  var showsPinned = true
  /// Cards get an empty gap to drag rather than a line.
  var gap: CGFloat?
  /// The pinned pane's size along `axis`.
  @Binding var size: Double
  @ViewBuilder let first: () -> First
  @ViewBuilder let second: () -> Second

  @State private var total: CGSize = .zero
  @State private var dragStart: CGFloat?

  private var horizontal: Bool { axis == .horizontal }
  private var length: CGFloat { horizontal ? total.width : total.height }
  private var divider: CGFloat { gap ?? SplitHandle.thickness }

  /// The pinned pane's size as laid out.
  private var extent: CGFloat {
    Self.extent(CGFloat(size), total: length, min: pinnedMin, max: pinnedMax, otherMin: otherMin, divider: divider)
  }

  /// `wanted`, held between its bounds and squeezed when the other pane would
  /// drop below its minimum; too little room for both, the pinned pane gives way.
  nonisolated static func extent(
    _ wanted: CGFloat, total: CGFloat, min lower: CGFloat, max upper: CGFloat, otherMin: CGFloat,
    divider: CGFloat = SplitHandle.thickness
  ) -> CGFloat {
    let held = Swift.min(Swift.max(wanted, lower), upper)
    guard total > 0 else { return held }
    let room = total - otherMin - divider
    return Swift.max(Swift.min(held, room), Swift.min(lower, Swift.max(room, 0)))
  }

  var body: some View {
    let layout = horizontal ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
    layout {
      if pinned == .first {
        if showsPinned {
          sized(first())
          handle
        }
        second().frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        first().frame(maxWidth: .infinity, maxHeight: .infinity)
        if showsPinned {
          handle
          sized(second())
        }
      }
    }
    .onGeometryChange(for: CGSize.self) { $0.size } action: { total = $0 }
  }

  private func sized(_ pane: some View) -> some View {
    pane.frame(width: horizontal ? extent : nil, height: horizontal ? nil : extent)
  }

  private var handle: some View {
    SplitHandle(axis: axis, gap: gap)
      .gesture(
        DragGesture(minimumDistance: 1)
          .onChanged { value in
            let start = dragStart ?? extent
            dragStart = start
            let moved = horizontal ? value.translation.width : value.translation.height
            // Stored as shown, so an over-drag doesn't make a bigger window jump to it later.
            size = Double(
              Self.extent(
                pinned == .first ? start + moved : start - moved, total: length, min: pinnedMin, max: pinnedMax,
                otherMin: otherMin, divider: divider))
          }
          .onEnded { _ in dragStart = nil })
  }
}
