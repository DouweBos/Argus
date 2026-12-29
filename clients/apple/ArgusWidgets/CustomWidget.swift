import AppIntents
import ArgusKit
import ArgusWidgetUI
import SwiftUI
import WidgetKit

/// "Argus Custom": one of the widgets the user built with the Assistant, picked
/// in the widget's settings, drawn from the values its computer last sent.
struct ArgusCustomWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(
      kind: WidgetKind.custom, intent: SelectCustomWidgetIntent.self, provider: CustomWidgetProvider()
    ) { entry in
      CustomWidgetEntryView(entry: entry)
    }
    .configurationDisplayName("Argus Custom")
    .description("A widget you made in Argus: open PRs, CI on main, a release countdown.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

// MARK: Picking one

struct SelectCustomWidgetIntent: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Custom Widget"
  static let description = IntentDescription("Pick which of your custom widgets this shows.")

  @Parameter(title: "Widget")
  var widget: CustomWidgetEntity?
}

/// A custom widget on one paired computer.
struct CustomWidgetEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Custom Widget"
  static let defaultQuery = CustomWidgetQuery()

  /// The computer and the widget, as `<hostId>|<widgetId>`.
  let id: String
  let title: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

  static func id(hostId: String, widgetId: String) -> String { "\(hostId)|\(widgetId)" }

  var parts: (hostId: String, widgetId: String)? {
    guard let bar = id.firstIndex(of: "|") else { return nil }
    return (String(id[..<bar]), String(id[id.index(after: bar)...]))
  }
}

struct CustomWidgetQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [CustomWidgetEntity] {
    Self.all().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [CustomWidgetEntity] { Self.all() }

  func defaultResult() async -> CustomWidgetEntity? { Self.all().first }

  /// Every computer's widgets; with more than one computer, each names its own.
  static func all() -> [CustomWidgetEntity] {
    let snapshot = WidgetSnapshotStore.load()
    let several = snapshot.hosts.count { !$0.customWidgets.isEmpty } > 1
    return snapshot.customWidgets.map { host, widget in
      CustomWidgetEntity(
        id: CustomWidgetEntity.id(hostId: host.id, widgetId: widget.id),
        title: several ? "\(widget.title) · \(host.name)" : widget.title)
    }
  }
}

// MARK: Timeline

struct CustomWidgetEntry: TimelineEntry {
  enum Content {
    case widget(WidgetSnapshot.CustomWidget, updatedAt: Date)
    /// The picked widget is gone from its computer.
    case removed
    /// Nothing picked yet; `any` says whether there is anything to pick.
    case unpicked(any: Bool)
  }

  let date: Date
  let content: Content

  /// Past an hour without news from its computer, the values dim.
  var stale: Bool {
    if case .widget(_, let updatedAt) = content { return date.timeIntervalSince(updatedAt) > 3600 }
    return false
  }
}

/// Reads the shared snapshot; the app reloads the timeline when it writes one,
/// so the only scheduled entries are a countdown reaching zero and going stale.
struct CustomWidgetProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> CustomWidgetEntry {
    CustomWidgetEntry(date: Date(), content: .widget(.sample, updatedAt: Date()))
  }

  func snapshot(for configuration: SelectCustomWidgetIntent, in context: Context) async -> CustomWidgetEntry {
    let entry = Self.entry(for: configuration, at: Date())
    if context.isPreview, case .unpicked = entry.content {
      return CustomWidgetEntry(date: Date(), content: .widget(.sample, updatedAt: Date()))
    }
    return entry
  }

  func timeline(for configuration: SelectCustomWidgetIntent, in context: Context) async -> Timeline<CustomWidgetEntry> {
    let now = Date()
    let first = Self.entry(for: configuration, at: now)
    var dates: [Date] = []
    if case .widget(let widget, let updatedAt) = first.content {
      dates = (widget.view?.countdownDates ?? []) + [updatedAt.addingTimeInterval(3600)]
    }
    let later = Set(dates.filter { $0 > now }).sorted().prefix(4)
    let entries = [first] + later.map { CustomWidgetEntry(date: $0, content: first.content) }
    return Timeline(entries: entries, policy: .never)
  }

  static func entry(for configuration: SelectCustomWidgetIntent, at date: Date) -> CustomWidgetEntry {
    let snapshot = WidgetSnapshotStore.load()
    guard let picked = configuration.widget else {
      return CustomWidgetEntry(date: date, content: .unpicked(any: !snapshot.customWidgets.isEmpty))
    }
    guard let parts = picked.parts, let found = snapshot.customWidget(hostId: parts.hostId, id: parts.widgetId) else {
      return CustomWidgetEntry(date: date, content: .removed)
    }
    let updatedAt = max(found.host.updatedAt, found.widget.refreshedAt ?? .distantPast)
    return CustomWidgetEntry(date: date, content: .widget(found.widget, updatedAt: updatedAt))
  }
}

// MARK: Drawing it

struct CustomWidgetEntryView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme
  let entry: CustomWidgetEntry

  private var size: ArgusProtocol.WidgetSize {
    switch family {
    case .systemLarge, .systemExtraLarge: .large
    case .systemMedium: .medium
    default: .small
    }
  }

  private static let widgetsURL = WidgetLink.url(path: "/widgets")

  var body: some View {
    switch entry.content {
    case .widget(let widget, _):
      CustomWidgetRenderer(
        title: widget.title, view: widget.view, accent: widget.accent, sizes: widget.sizes, size: size,
        status: widget.status, stale: entry.stale, rowLinks: true, now: entry.date
      )
      .privacySensitive()
      .containerBackground(for: .widget) { WidgetPalette.surface(widget.accent, scheme: scheme) }
      .widgetURL(widget.url)
    case .removed:
      CustomWidgetPlaceholder(title: nil, message: "Widget removed")
        .argusWidgetBackground()
        .widgetURL(Self.widgetsURL)
    case .unpicked(let any):
      CustomWidgetPlaceholder(
        title: "Argus Custom",
        message: any ? "Touch and hold, then Edit Widget to pick one" : "Make one in Argus under Widgets"
      )
      .argusWidgetBackground()
      .widgetURL(Self.widgetsURL)
    }
  }
}

extension WidgetSnapshot.CustomWidget {
  /// The widget gallery's preview, before the user has made one.
  static let sample: Self = {
    typealias View = ArgusProtocol.WidgetView
    let rows = [
      ArgusProtocol.WidgetRow(title: "Custom widgets on the Home Screen", caption: "#812 · maya · 2h ago"),
      ArgusProtocol.WidgetRow(title: "Faster worktree setup", caption: "#809 · sam · 5h ago"),
      ArgusProtocol.WidgetRow(title: "Fix sign-in timeout on Android", caption: "#806 · lee · 20h ago"),
    ]
    let view = View(
      type: .stack,
      children: [
        View(type: .text, text: "argus", style: .caption),
        View(type: .metric, value: "4", label: "PRs to review"),
        View(type: .list, sizes: [.medium, .large], rows: rows),
      ])
    return Self(
      id: "sample", title: "PRs to review", accent: .blue, sizes: [.small, .medium, .large], view: view, status: .ok,
      refreshedAt: Date(), url: WidgetLink.url(path: "/widgets"))
  }()
}

#Preview("Small", as: .systemSmall) { ArgusCustomWidget() } timeline: {
  CustomWidgetEntry(date: .now, content: .widget(.sample, updatedAt: .now))
}
#Preview("Medium", as: .systemMedium) { ArgusCustomWidget() } timeline: {
  CustomWidgetEntry(date: .now, content: .widget(.sample, updatedAt: .now))
}
