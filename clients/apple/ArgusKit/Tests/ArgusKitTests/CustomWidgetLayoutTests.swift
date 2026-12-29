import Foundation
import Testing

@testable import ArgusKit

struct CustomWidgetLayoutTests {
  private typealias View = ArgusProtocol.WidgetView

  private func rows(_ count: Int) -> [ArgusProtocol.WidgetRow] {
    (0..<count).map { ArgusProtocol.WidgetRow(title: "PR \($0)") }
  }

  @Test func listsCutToTheSizeAndTheirOwnLimit() {
    let list = View(type: .list, rows: rows(10))
    #expect(list.rows(at: .small).count == 2)
    #expect(list.rows(at: .medium).count == 3)
    #expect(list.rows(at: .large).count == 8)
    #expect(View(type: .list, rows: rows(10), limit: 5).rows(at: .large).count == 5)
    #expect(View(type: .list, rows: rows(1)).rows(at: .large).count == 1)
  }

  @Test func nodesWithSizesShowOnlyAtThem() {
    let stack = View(
      type: .stack,
      children: [View(type: .text, text: "always"), View(type: .list, sizes: [.medium, .large], rows: rows(3))])
    #expect(stack.children(at: .small).map(\.type) == [.text])
    #expect(stack.children(at: .large).map(\.type) == [.text, .list])
  }

  @Test func sizesSortSmallToLarge() {
    #expect([ArgusProtocol.WidgetSize.large, .small].ordered == [.small, .large])
  }

  @Test func countdownDatesComeFromTheWholeTree() {
    let date = 1_800_000_000_000.0
    let stack = View(type: .stack, children: [View(type: .countdown, date: date)])
    #expect(stack.countdownDates == [Date(timeIntervalSince1970: date / 1000)])
  }

  @Test func customLinksTagArgusOnesAndKeepWebOnes() {
    #expect(WidgetLink.custom("argus://sessions/s1/agents")?.absoluteString == "argus://sessions/s1/agents?src=widget")
    #expect(WidgetLink.custom("https://github.com/houwert/argus/pull/812")?.host() == "github.com")
    #expect(WidgetLink.custom("file:///etc/passwd") == nil)
    #expect(WidgetLink.custom(nil) == nil)
  }

  @Test func oldSnapshotsDecodeWithNoCustomWidgets() throws {
    let json = """
      {"hosts":[{"id":"a","name":"Studio","updatedAt":0,"agents":[],"proposals":[],"proposalCount":0,"usage":[]}]}
      """
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: Data(json.utf8))
    #expect(snapshot.hosts.first?.customWidgets.isEmpty == true)
  }

  @Test func customWidgetsRoundTripAndCompareByView() throws {
    let widget = WidgetSnapshot.CustomWidget(
      id: "w1", title: "PRs", accent: .blue, sizes: [.small], view: View(type: .metric, value: "4"), status: .ok,
      refreshedAt: Date(timeIntervalSince1970: 10), url: URL(string: "argus://widgets/w1")!)
    let decoded = try JSONDecoder().decode(
      WidgetSnapshot.CustomWidget.self, from: JSONEncoder().encode(widget))
    #expect(decoded == widget)
    var changed = widget
    changed.view = View(type: .metric, value: "5")
    #expect(changed != widget)
  }
}
