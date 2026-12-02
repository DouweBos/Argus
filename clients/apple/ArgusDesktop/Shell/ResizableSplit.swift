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
  /// The size while a drag is under way; the binding hears it once, when the drag ends, so a model or the
  /// defaults aren't written (and everything watching them redrawn) every frame. Gesture state, so a drag
  /// that's cancelled rather than ended (the split rebuilt, the window giving up key) can't leave it behind.
  @GestureState private var dragged: CGFloat?

  private var horizontal: Bool { axis == .horizontal }
  private var length: CGFloat { horizontal ? total.width : total.height }
  private var divider: CGFloat { gap ?? SplitHandle.thickness }

  /// The pinned pane's size as kept, held as shown; a drag starts from it, since nothing writes it mid-drag.
  private var held: CGFloat {
    Self.extent(CGFloat(size), total: length, min: pinnedMin, max: pinnedMax, otherMin: otherMin, divider: divider)
  }

  /// The pinned pane's size as laid out.
  private var extent: CGFloat { dragged ?? held }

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
        flexible(second())
      } else {
        flexible(first())
        if showsPinned {
          handle
          sized(second())
        }
      }
    }
    .onGeometryChange(for: CGSize.self) { $0.size } action: { total = $0 }
  }

  /// The other pane takes the rest along the axis, and only along it, as each split did on its own.
  private func flexible(_ pane: some View) -> some View {
    pane.frame(maxWidth: horizontal ? .infinity : nil, maxHeight: horizontal ? nil : .infinity)
  }

  private func sized(_ pane: some View) -> some View {
    pane.frame(width: horizontal ? extent : nil, height: horizontal ? nil : extent)
  }

  /// The pinned pane's size `translation` from `start`, held as shown, so an over-drag doesn't make a bigger
  /// window jump to it later. Dragging towards the pinned pane shrinks it.
  nonisolated static func dragged(
    from start: CGFloat, by translation: CGSize, axis: Axis, pinned: Pinned, total: CGFloat, min lower: CGFloat,
    max upper: CGFloat, otherMin: CGFloat, divider: CGFloat = SplitHandle.thickness
  ) -> CGFloat {
    let moved = axis == .horizontal ? translation.width : translation.height
    return extent(
      pinned == .first ? start + moved : start - moved, total: total, min: lower, max: upper, otherMin: otherMin,
      divider: divider)
  }

  private func dragged(by translation: CGSize) -> CGFloat {
    Self.dragged(
      from: held, by: translation, axis: axis, pinned: pinned, total: length, min: pinnedMin, max: pinnedMax,
      otherMin: otherMin, divider: divider)
  }

  private var handle: some View {
    SplitHandle(axis: axis, gap: gap)
      .gesture(
        // Measured in the window: the handle moves with the drag, so its own coordinates would feed each
        // frame's movement back into the next and the divider would jitter.
        DragGesture(minimumDistance: 1, coordinateSpace: .global)
          .updating($dragged) { value, state, _ in state = dragged(by: value.translation) }
          .onEnded { value in
            // From the release itself: the last move can arrive with it, never as a change of its own.
            // And only a drag that moved it, or a click on a squeezed pane's divider would keep the squeezed size.
            let final = dragged(by: value.translation)
            if final != held { size = Double(final) }
          })
  }
}
