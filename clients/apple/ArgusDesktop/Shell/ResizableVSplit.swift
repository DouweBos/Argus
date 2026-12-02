import SwiftUI

/// A pane over an optional bottom panel at a height remembered in the
/// defaults: a `ResizableSplit` along the vertical axis.
struct ResizableVSplit<Top: View, Bottom: View>: View {
  private let topMin: CGFloat
  private let bottomMin: CGFloat
  private let showsBottom: Bool
  /// Cards stacked get an empty gap to drag rather than a line.
  private var gap: CGFloat?
  @ViewBuilder private let top: () -> Top
  @ViewBuilder private let bottom: () -> Bottom
  @AppStorage private var stored: Double

  init(
    key: String, topMin: CGFloat, bottomMin: CGFloat, bottomIdeal: CGFloat, showsBottom: Bool, gap: CGFloat? = nil,
    @ViewBuilder top: @escaping () -> Top, @ViewBuilder bottom: @escaping () -> Bottom
  ) {
    self.topMin = topMin
    self.bottomMin = bottomMin
    self.showsBottom = showsBottom
    self.gap = gap
    self.top = top
    self.bottom = bottom
    _stored = AppStorage(wrappedValue: Double(bottomIdeal), "split.\(key)")
  }

  var body: some View {
    ResizableSplit(
      axis: .vertical, pinned: .second, pinnedMin: bottomMin, pinnedMax: .greatestFiniteMagnitude, otherMin: topMin,
      showsPinned: showsBottom, gap: gap, size: $stored, first: top, second: bottom)
  }
}
