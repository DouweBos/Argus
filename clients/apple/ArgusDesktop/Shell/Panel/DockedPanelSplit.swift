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

  /// The panel's bounds and what it leaves the centre, along the dock's axis — one place for the layout and the tests.
  struct Bounds: Equatable {
    var min: CGFloat
    var max: CGFloat
    var centreMin: CGFloat
  }

  static func bounds(_ dock: PanelDock, centreMinWidth: CGFloat) -> Bounds {
    switch dock {
    case .right: Bounds(min: SidePanelModel.minWidth, max: SidePanelModel.maxWidth, centreMin: centreMinWidth)
    case .bottom:
      Bounds(min: SidePanelModel.minHeight, max: .greatestFiniteMagnitude, centreMin: SidePanelModel.centreMinHeight)
    }
  }

  /// The panel's extent along the dock's axis for `wanted`, in `total` of room.
  static func extent(_ dock: PanelDock, _ wanted: CGFloat, total: CGFloat, centreMinWidth: CGFloat) -> CGFloat {
    let bounds = bounds(dock, centreMinWidth: centreMinWidth)
    return ResizableSplit<EmptyView, EmptyView>.extent(
      wanted, total: total, min: bounds.min, max: bounds.max, otherMin: bounds.centreMin)
  }

  var body: some View {
    let right = dock == .right
    let bounds = Self.bounds(dock, centreMinWidth: centreMinWidth)
    ResizableSplit(
      axis: right ? .horizontal : .vertical, pinned: .second, pinnedMin: bounds.min, pinnedMax: bounds.max,
      otherMin: bounds.centreMin, showsPinned: showsPanel, size: right ? $width : $height, first: centre,
      second: panel
    )
    // The panel's own chrome (its dock button, its icons) follows where it's drawn.
    .environment(\.panelDock, dock)
  }
}

extension EnvironmentValues {
  /// Where the side panel around a view is docked; `DockedPanelSplit` sets it.
  @Entry var panelDock: PanelDock = .right
  /// The panel sits at the bottom only because the window is too narrow for it on the right.
  @Entry var panelDockedToFit = false
  /// The git view's sidebar gave way because the window is too narrow for it.
  @Entry var gitSidebarCollapsed = false
}
