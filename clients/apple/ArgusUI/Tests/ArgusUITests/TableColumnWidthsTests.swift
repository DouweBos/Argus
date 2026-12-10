import CoreGraphics
import Testing

@testable import ArgusUI

@Suite("Table column widths")
struct TableColumnWidthsTests {
  @Test("a table that fits spreads the spare room by natural width")
  func fits() {
    #expect(TableColumnWidths.fit(natural: [40, 100, 200], available: 680) == [80, 200, 400])
  }

  @Test("short columns keep their width, the prose column outgrows the path column")
  func reviewTable() {
    let widths = TableColumnWidths.fit(natural: [30, 330, 80, 2000], available: 772)
    #expect(widths[0] == 30)
    #expect(widths[2] == 80)
    #expect(widths[1] > 150 && widths[1] < 330)
    #expect(widths[3] > widths[1] * 1.5)
    #expect(abs(widths.reduce(0, +) - 772) < 0.5)
  }

  @Test("too narrow for every floor, the table grows wider than the space and scrolls")
  func narrow() {
    let widths = TableColumnWidths.fit(natural: [300, 300, 300, 300], available: 200)
    #expect(widths == [90, 90, 90, 90])
  }

  @Test("before the space is known, long columns are capped")
  func provisional() {
    #expect(TableColumnWidths.fit(natural: [40, 900], available: nil) == [40, 320])
  }
}
