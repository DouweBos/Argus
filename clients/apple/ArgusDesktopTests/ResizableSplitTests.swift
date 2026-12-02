import SwiftUI
import Testing

@testable import Argus

struct ResizableSplitTests {
  private func width(_ stored: CGFloat, total: CGFloat) -> CGFloat {
    ResizableSplit<EmptyView, EmptyView>.extent(stored, total: total, min: 200, max: 500, otherMin: 300)
  }

  @Test func keepsTheRememberedWidthWithinItsBounds() {
    #expect(width(320, total: 1200) == 320)
    #expect(width(900, total: 1200) == 500)
    #expect(width(50, total: 1200) == 200)
  }

  @Test func givesUpWidthBeforeTheTrailingPaneDropsBelowItsMinimum() {
    #expect(width(480, total: 700) == 393)
    // Too narrow for both minimums: the leading pane goes below its own.
    #expect(width(480, total: 450) == 143)
    #expect(width(480, total: 0) == 480)
  }

  @Test func aGapBetweenCardsTakesTheGapNotTheHairline() {
    #expect(ResizableSplit<EmptyView, EmptyView>.extent(500, total: 800, min: 200, max: 600, otherMin: 300, divider: 12) == 488)
  }

  @Test func dragTowardsThePinnedPaneShrinksIt() {
    func drag(_ axis: Axis, _ pinned: ResizableSplit<EmptyView, EmptyView>.Pinned, _ by: CGSize) -> CGFloat {
      ResizableSplit<EmptyView, EmptyView>.dragged(
        from: 320, by: by, axis: axis, pinned: pinned, total: 900, min: 100, max: 800, otherMin: 100)
    }
    // A bottom panel: down shrinks it, up grows it.
    #expect(drag(.vertical, .second, CGSize(width: 0, height: 50)) == 270)
    #expect(drag(.vertical, .second, CGSize(width: 0, height: -50)) == 370)
    // A pinned top or leading pane grows the way the pointer goes.
    #expect(drag(.vertical, .first, CGSize(width: 0, height: 50)) == 370)
    #expect(drag(.horizontal, .first, CGSize(width: 50, height: 0)) == 370)
    // A right panel: left grows it.
    #expect(drag(.horizontal, .second, CGSize(width: -50, height: 0)) == 370)
    // Across the axis does nothing, so a click with a wobble doesn't save a size.
    #expect(drag(.horizontal, .second, CGSize(width: 0, height: 40)) == 320)
  }

  @Test func aDragPastTheRoomStopsWhereTheOtherPaneKeepsItsMinimum() {
    func drag(divider: CGFloat) -> CGFloat {
      ResizableSplit<EmptyView, EmptyView>.dragged(
        from: 320, by: CGSize(width: 0, height: -1000), axis: .vertical, pinned: .second, total: 700, min: 180,
        max: .greatestFiniteMagnitude, otherMin: 280, divider: divider)
    }
    #expect(drag(divider: SplitHandle.thickness) == 413)
    // A gap between cards takes its own width, not the hairline's.
    #expect(drag(divider: 12) == 408)
  }
}
