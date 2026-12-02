import SwiftUI

/// The centre with the side panel docked beside it or under it: a
/// `ResizableSplit` whose axis follows the dock, so switching it moves the
/// panel without rebuilding it — its terminals keep their views and scrollback.
struct DockedPanelSplit<Centre: View, Panel: View>: View {
  let dock: PanelDock
  /// The panel's size along each axis, kept apart so switching back restores the other.
  @Binding var width: Double
  @Binding var height: Double
  /// What the centre keeps beside a right panel; under a bottom one it keeps `SidePanelModel.centreMinHeight`.
  let centreMinWidth: CGFloat
  /// False hides the panel and its divider; its size is kept for when it's back.
  let showsPanel: Bool
  @ViewBuilder let centre: () -> Centre
  @ViewBuilder let panel: () -> Panel

  /// A right panel's width: between its bounds, and never so wide the centre drops below `centreMin`.
  static func rightWidth(_ wanted: CGFloat, total: CGFloat, centreMin: CGFloat) -> CGFloat {
    ResizableSplit<EmptyView, EmptyView>.extent(
      wanted, total: total, min: SidePanelModel.minWidth, max: SidePanelModel.maxWidth, otherMin: centreMin)
  }

  /// A bottom panel's height: at least its minimum, and never so tall the
  /// centre drops below its own; a window too short for both squeezes the panel.
  static func bottomHeight(_ wanted: CGFloat, total: CGFloat) -> CGFloat {
    ResizableSplit<EmptyView, EmptyView>.extent(
      wanted, total: total, min: SidePanelModel.minHeight, max: .greatestFiniteMagnitude,
      otherMin: SidePanelModel.centreMinHeight)
  }

  var body: some View {
    let right = dock == .right
    ResizableSplit(
      axis: right ? .horizontal : .vertical, pinned: .second,
      pinnedMin: right ? SidePanelModel.minWidth : SidePanelModel.minHeight,
      pinnedMax: right ? SidePanelModel.maxWidth : .greatestFiniteMagnitude,
      otherMin: right ? centreMinWidth : SidePanelModel.centreMinHeight,
      showsPinned: showsPanel, size: right ? $width : $height, first: centre, second: panel
    )
    // The panel's own chrome (its dock button, its icons) follows where it's drawn.
    .environment(\.panelDock, dock)
  }
}

extension EnvironmentValues {
  /// Where the side panel around a view is docked; `DockedPanelSplit` sets it.
  @Entry var panelDock: PanelDock = .right
}
