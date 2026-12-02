import AppKit
import ArgusUI
import SwiftUI

/// The draggable divider between two panes: a hairline (or an empty gap
/// between cards) with the resize cursor. The split it sits in adds the drag.
struct SplitHandle: View {
  @Environment(\.theme) private var theme
  /// `.horizontal` for panes side by side, `.vertical` for stacked ones.
  let axis: Axis
  var gap: CGFloat?

  /// What a hairline handle takes along the split's axis: the line and 3 each side.
  nonisolated static let thickness: CGFloat = 7

  private var sideBySide: Bool { axis == .horizontal }

  var body: some View {
    Group {
      if let gap {
        Color.clear.frame(width: sideBySide ? gap : nil, height: sideBySide ? nil : gap)
      } else {
        Rectangle().fill(theme.border)
          .frame(width: sideBySide ? 1 : nil, height: sideBySide ? nil : 1)
          .padding(sideBySide ? .horizontal : .vertical, (Self.thickness - 1) / 2)
      }
    }
    .contentShape(Rectangle())
    .onHover { inside in
      if inside { (sideBySide ? NSCursor.resizeLeftRight : NSCursor.resizeUpDown).push() } else { NSCursor.pop() }
    }
    .accessibilityLabel("Resize")
  }
}
