import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

@MainActor
@Suite("Custom widgets on the host store")
struct CustomWidgetsStoreTests {
  private func host(_ fixtures: [String: String] = GalleryFixtures.widgets) async -> HostStore {
    let host = HostStore()
    await host.attach(GalleryBackend(fixtures))
    return host
  }

  @Test("lists the computer's widgets newest first, and the templates")
  func load() async {
    let host = await host()
    await host.loadCustomWidgets()
    await host.loadWidgetTemplates()
    #expect(host.customWidgetsLoaded)
    #expect(host.customWidgets.count == 11)
    #expect(host.customWidgets.first?.id == GalleryFixtures.pendingWidgetId)
    #expect(host.customWidget(id: GalleryFixtures.failedWidgetId)?.error == GalleryFixtures.widgetCommandError)
    #expect(host.widgetTemplates.count == 9)
    #expect(host.widgetTemplates.allSatisfy { !$0.sizes.isEmpty })
  }

  @Test("widgets.changed replaces the list")
  func liveEvent() async throws {
    let host = await host()
    await host.loadCustomWidgets()
    let one = try #require(GalleryFixtures.customWidgetRecords.first)
    let json = #"{"seq":1,"event":"widgets.changed","payload":\#(GalleryJSON.encode(["widgets": [one]]))}"#
    host.handle(try ProtocolCodec.decoder.decode(EventEnvelope.self, from: Data(json.utf8)))
    #expect(host.customWidgets.map(\.id) == ["w-prs"])
  }

  @Test("a reset forgets the last computer's widgets")
  func reset() async {
    let host = await host()
    await host.loadCustomWidgets()
    host.reset()
    #expect(host.customWidgets.isEmpty)
    #expect(!host.customWidgetsLoaded)
  }

  @Test("captions say when it refreshed, or why it didn't")
  func captions() throws {
    let now = Date(timeIntervalSince1970: 1_000_000)
    let widgets = GalleryFixtures.customWidgets
    func widget(_ id: String) throws -> ArgusProtocol.CustomWidget {
      var widget = try #require(widgets.first { $0.id == id })
      widget.refreshedAt = widget.refreshedAt.map { _ in now.timeIntervalSince1970 * 1000 - 2 * 3_600_000 }
      return widget
    }
    #expect(CustomWidgetText.caption(try widget("w-prs"), now: now) == .init(text: "Updated 2h ago", warning: false))
    #expect(
      CustomWidgetText.caption(try widget(GalleryFixtures.failedWidgetId), now: now)
        == .init(text: "Couldn't refresh · 2h ago", warning: true))
    #expect(CustomWidgetText.caption(try widget("w-cycle"), now: now).text == "Refreshing")
    #expect(CustomWidgetText.caption(try widget("w-prs"), refreshing: true, now: now).text == "Refreshing")
    #expect(CustomWidgetText.caption(try widget(GalleryFixtures.pendingWidgetId), now: now).warning)
    #expect(CustomWidgetText.ago(now.timeIntervalSince1970 * 1000 - 5 * 60_000, now: now) == "5m ago")
  }

  @Test("a widget change reads as one in the transcript")
  func changeSummary() throws {
    let summary = try #require(GalleryFixtures.widgetChangeSummary(GalleryFixtures.widgetChangeId))
    #expect(summary.kind == .widget)
    #expect(summary.title == "Created widget")
    #expect(summary.rows.map(\.label) == ["Source", "Refresh", "Sizes"])
  }
}

@MainActor
@Suite("Custom widgets in the widget snapshot")
struct CustomWidgetSnapshotTests {
  @Test("carries each widget with its own link, else its row on the computer's Widgets screen")
  func links() async {
    let host = HostStore()
    await host.attach(GalleryBackend(GalleryFixtures.widgets))
    await host.loadCustomWidgets()
    let snapshot = WidgetSnapshot.Host(host: host, proposals: [], id: "mac-1", name: "Studio")
    #expect(snapshot.customWidgets.count == 11)
    let prs = snapshot.customWidgets.first { $0.id == "w-prs" }
    #expect(prs?.url.host() == "github.com")
    let failed = snapshot.customWidgets.first { $0.id == GalleryFixtures.failedWidgetId }
    #expect(failed?.url.absoluteString == "argus://widgets/w-my-prs?host=mac-1&src=widget")
    #expect(failed?.status == .failed && failed?.view != nil)
  }
}
