import Foundation
import SwiftUI
import Testing

@testable import Argus

@MainActor
struct PanelDockTests {
  private func defaults() -> UserDefaults {
    let name = "argus-tests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: name)!
    defaults.removePersistentDomain(forName: name)
    return defaults
  }

  /// The bottom panel's height as `DockedPanelSplit` lays it out.
  private func height(_ wanted: CGFloat, total: CGFloat) -> CGFloat {
    DockedPanelSplit<EmptyView, EmptyView>.extent(.bottom, wanted, total: total, centreMinWidth: 420)
  }

  @Test func defaultsToRightAndPersistsBottom() {
    let store = defaults()
    let prefs = AppPreferences(defaults: store)
    #expect(prefs.panelDock == .right)
    prefs.panelDock = .bottom
    #expect(AppPreferences(defaults: store).panelDock == .bottom)
  }

  @Test func anUnknownValueFallsBackToRight() {
    let store = defaults()
    store.set("left", forKey: "argus:panel.dock")
    #expect(AppPreferences(defaults: store).panelDock == .right)
  }

  @Test func aPanelStateFromBeforeTheHeightDecodes() throws {
    let json = #"{"open":true,"tabs":[{"kind":"diff"}],"selected":"diff","width":512}"#
    let state = try JSONDecoder().decode(PanelState.self, from: Data(json.utf8))
    #expect(state.open)
    #expect(state.width == 512)
    #expect(state.height == nil)
  }

  @Test func heightIsKeptPerSessionApartFromWidth() {
    let file = FileManager.default.temporaryDirectory
      .appendingPathComponent("argus-panel-dock-\(UUID().uuidString)").appendingPathComponent("x.plist")
    let panels = SidePanelModel(defaults: HomeDefaults(file: file))
    #expect(panels.height("s1") == Double(SidePanelModel.idealHeight))
    panels.setWidth(512, session: "s1")
    panels.setHeight(240, session: "s1")
    panels.setHeight(400, session: "s2")
    panels.save()
    let reopened = SidePanelModel(defaults: HomeDefaults(file: file))
    #expect(reopened.width("s1") == 512)
    #expect(reopened.height("s1") == 240)
    #expect(reopened.height("s2") == 400)
    #expect(reopened.height(nil) == Double(SidePanelModel.idealHeight))
  }

  @Test func theInspectorLaysOutInARowOnlyWhenWideAndShort() {
    #expect(InspectionView.isWide(CGSize(width: 1100, height: 300)))
    #expect(!InspectionView.isWide(CGSize(width: 420, height: 800)))
    #expect(!InspectionView.isWide(CGSize(width: 800, height: 600)))
    #expect(!InspectionView.isWide(.zero))
  }

  @Test func aBottomPanelLeavesTheGitViewItsSidebarSooner() {
    #expect(MainWindow.roomyGitWidth(dock: .right) == MainWindow.roomyGitWidth)
    #expect(MainWindow.roomyGitWidth(dock: .bottom) == MainWindow.roomyGitWidth - SidePanelModel.minWidth - SplitHandle.thickness)
  }

  @Test func aBottomPanelLeavesTheCentreItsMinimum() {
    // A drag past the top stops where the centre keeps 280 and the divider 7.
    #expect(height(320 + 500, total: 700) == 413)
    // A drag past the bottom stops at the panel's minimum.
    #expect(height(320 - 500, total: 900) == 180)
    // A window too short for both: the panel gives way below its own minimum.
    #expect(height(320, total: 400) == 113)
  }

  @Test func aBottomPanelKeepsItsHeightBeforeItsFirstLayout() {
    #expect(height(320, total: 0) == 320)
    #expect(height(320, total: 200) == 0)
  }

  @Test func theInspectorRowStartsPastOnePointSixToOne() {
    #expect(!InspectionView.isWide(CGSize(width: 480, height: 300)))
    #expect(InspectionView.isWide(CGSize(width: 481, height: 300)))
  }

  @Test func aDockChangeIsReportedWithItsPositionAndSource() {
    let event = MacTelemetryEvent.panelDocked(position: .bottom, via: .tabStrip)
    #expect(event.name == "mac_panel_docked")
    #expect(event.properties["position"] as? String == "bottom")
    #expect(event.properties["via"] as? String == "tab_strip")
  }

  @Test func aRightPanelStaysBetweenItsBoundsAndLeavesTheCentreItsMinimum() {
    func width(_ wanted: CGFloat, total: CGFloat) -> CGFloat {
      DockedPanelSplit<EmptyView, EmptyView>.extent(.right, wanted, total: total, centreMinWidth: 420)
    }
    #expect(width(2000, total: 3000) == SidePanelModel.maxWidth)
    #expect(width(100, total: 1400) == SidePanelModel.minWidth)
    #expect(width(1300, total: 900) == 473)
  }

  @Test func theInspectorRowHoldsUntilOnePointFourToOne() {
    #expect(InspectionView.isWide(CGSize(width: 450, height: 300), wasWide: true))
    #expect(!InspectionView.isWide(CGSize(width: 450, height: 300), wasWide: false))
    #expect(!InspectionView.isWide(CGSize(width: 420, height: 300), wasWide: true))
    #expect(InspectionView.isWide(.zero, wasWide: true))
  }

  /// The window's 600pt minimum, less a generous toolbar, holds both minimums, so a bottom panel never squeezes.
  @Test func aBottomPanelFitsTheSmallestWindow() {
    let detail: CGFloat = 600 - 80
    #expect(SidePanelModel.minHeight + SidePanelModel.centreMinHeight + SplitHandle.thickness <= detail)
  }

  @Test func dockingWhereItAlreadyIsReportsNothing() {
    let store = defaults()
    let prefs = AppPreferences(defaults: store)
    #expect(prefs.dock(.right, via: .menu) == nil)
    let event = prefs.dock(.bottom, via: .palette)
    #expect(event?.name == "mac_panel_docked")
    #expect(event?.properties["position"] as? String == "bottom")
    #expect(event?.properties["via"] as? String == "palette")
    #expect(prefs.dock(.bottom, via: .settings) == nil)
    #expect(AppPreferences(defaults: store).panelDock == .bottom)
  }
}
