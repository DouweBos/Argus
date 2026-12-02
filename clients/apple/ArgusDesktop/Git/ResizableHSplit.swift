import SwiftUI

/// Two panes side by side, one at a width remembered in the defaults: a
/// `ResizableSplit` along the horizontal axis.
struct ResizableHSplit<Leading: View, Trailing: View>: View {
  private let pinned: ResizableSplit<Leading, Trailing>.Pinned
  private let pinnedMin: CGFloat
  private let pinnedMax: CGFloat
  private let otherMin: CGFloat
  private var showsPinned = true
  private var gap: CGFloat?
  @ViewBuilder private let leading: () -> Leading
  @ViewBuilder private let trailing: () -> Trailing
  @AppStorage private var stored: Double

  init(
    key: String, leadingMin: CGFloat, leadingIdeal: CGFloat, leadingMax: CGFloat, trailingMin: CGFloat,
    showsLeading: Bool = true, gap: CGFloat? = nil,
    @ViewBuilder leading: @escaping () -> Leading, @ViewBuilder trailing: @escaping () -> Trailing
  ) {
    self.init(
      key: key, pinned: .first, min: leadingMin, ideal: leadingIdeal, max: leadingMax, otherMin: trailingMin,
      leading: leading, trailing: trailing)
    showsPinned = showsLeading
    self.gap = gap
  }

  init(
    key: String, leadingMin: CGFloat, trailingMin: CGFloat, trailingIdeal: CGFloat, trailingMax: CGFloat,
    showsTrailing: Bool = true,
    @ViewBuilder leading: @escaping () -> Leading, @ViewBuilder trailing: @escaping () -> Trailing
  ) {
    self.init(
      key: key, pinned: .second, min: trailingMin, ideal: trailingIdeal, max: trailingMax, otherMin: leadingMin,
      leading: leading, trailing: trailing)
    showsPinned = showsTrailing
  }

  private init(
    key: String, pinned: ResizableSplit<Leading, Trailing>.Pinned, min: CGFloat, ideal: CGFloat, max: CGFloat,
    otherMin: CGFloat, leading: @escaping () -> Leading, trailing: @escaping () -> Trailing
  ) {
    self.pinned = pinned
    pinnedMin = min
    pinnedMax = max
    self.otherMin = otherMin
    self.leading = leading
    self.trailing = trailing
    _stored = AppStorage(wrappedValue: Double(ideal), "split.\(key)")
  }

  var body: some View {
    ResizableSplit(
      axis: .horizontal, pinned: pinned, pinnedMin: pinnedMin, pinnedMax: pinnedMax, otherMin: otherMin,
      showsPinned: showsPinned, gap: gap, size: $stored, first: leading, second: trailing)
  }
}
