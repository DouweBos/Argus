import ArgusCore
import ArgusUI
import SwiftUI

/// `/widgets`: the computer's custom widgets, then the templates to start one
/// from. Building happens in the Assistant's chat; a device that may only look
/// sees the widgets and nothing that changes them.
struct WidgetsView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  var focus: WidgetsFocus?

  private static let templatesAnchor = "templates"

  private var phase: LoadPhase {
    LoadPhase(loaded: host.customWidgetsLoaded, error: host.customWidgetsError, isEmpty: false)
  }

  private var highlighted: String? {
    if case .widget(let id) = focus { id } else { nil }
  }

  var body: some View {
    ScrollViewReader { proxy in
      List {
        Section("Your widgets") {
          if host.customWidgets.isEmpty {
            CustomWidgetsEmptyRow()
          } else {
            ForEach(host.customWidgets, id: \.id) { widget in
              CustomWidgetRow(
                widget: widget, refreshing: host.widgetsRefreshing.contains(widget.id), canControl: host.hasControl
              ) { act($0, on: widget) }
              .listRowBackground(highlighted == widget.id ? theme.accentSoft : nil)
              .id(widget.id)
            }
          }
        }
        // Building spends the runner, so templates are only for a device with control.
        if host.hasControl, !host.widgetTemplates.isEmpty {
          Section("Templates") {
            WidgetTemplatesGrid(templates: host.widgetTemplates) { template in
              compose(.template, templateId: template.id)
            }
            .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
            .listRowBackground(Color.clear)
          }
          .id(Self.templatesAnchor)
        }
      }
      .loadPhase(phase, loading: "Reading widgets", failedTitle: "Widgets unavailable", retry: load) { EmptyView() }
      .refreshable { await load() }
      .task(id: ObjectIdentifier(host)) { await load() }
      .task(id: ScrollKey(focus: focus, ready: host.customWidgetsLoaded && !host.widgetTemplates.isEmpty)) {
        guard host.customWidgetsLoaded else { return }
        try? await Task.sleep(for: .milliseconds(150))
        withAnimation {
          switch focus {
          case .templates: proxy.scrollTo(Self.templatesAnchor, anchor: .top)
          case .widget(let id): proxy.scrollTo(id, anchor: .center)
          case nil: break
          }
        }
      }
    }
    .navigationTitle("Widgets")
    .toolbar {
      if host.hasControl {
        ToolbarItem(placement: .topBarTrailing) {
          Button { compose(.new) } label: { Label("New Widget", systemImage: Icon.plus) }
        }
      }
    }
  }

  private struct ScrollKey: Equatable {
    let focus: WidgetsFocus?
    let ready: Bool
  }

  private func load() async {
    async let widgets: Void = host.loadCustomWidgets()
    async let templates: Void = host.loadWidgetTemplates()
    _ = await (widgets, templates)
  }

  private func act(_ action: CustomWidgetAction, on widget: ArgusProtocol.CustomWidget) {
    switch action {
    case .edit: compose(.edit, widgetId: widget.id)
    case .fix: compose(.fix, widgetId: widget.id)
    case .refresh: Task { await host.refreshCustomWidget(id: widget.id) }
    case .delete: Task { await host.deleteCustomWidget(id: widget.id) }
    }
  }

  /// The building chat: the Assistant's sheet, with the prompt waiting in its composer.
  private func compose(
    _ intent: ArgusProtocol.WidgetComposeIntent, templateId: String? = nil, widgetId: String? = nil
  ) {
    Task {
      guard await host.composeWidget(intent, templateId: templateId, widgetId: widgetId) != nil else { return }
      router.assistantShown = true
    }
  }
}

/// The one-time custom widgets intro, over Home: once, the first time the app is
/// connected with control after it ships. Seen is seen, however it was left.
struct WidgetIntroPrompt: ViewModifier {
  @Environment(\.theme) private var theme
  let host: HostStore
  let router: Router
  /// Another sheet asks first (telemetry consent), or the dev driver is steering.
  let held: Bool
  @AppStorage("widgets.introSeen") private var seen = false
  @State private var shown = false
  @State private var browsing = false

  private var eligible: Bool { !seen && !held && host.connection == .ready && host.hasControl }

  func body(content: Content) -> some View {
    content
      .task(id: eligible) {
        guard eligible else { return }
        if host.widgetTemplates.isEmpty { await host.loadWidgetTemplates() }
        // Let Home settle first, and never over the Assistant's sheet.
        try? await Task.sleep(for: .seconds(1.5))
        guard !Task.isCancelled, eligible, !host.widgetTemplates.isEmpty, !router.assistantShown else { return }
        seen = true
        browsing = false
        shown = true
        Telemetry.capture(.widgetIntro(action: .shown))
      }
      .sheet(isPresented: $shown, onDismiss: closed) {
        WidgetIntroSheet(templates: host.widgetTemplates) {
          browsing = true
          shown = false
        } dismiss: {
          shown = false
        }
        .environment(\.theme, theme)
      }
  }

  private func closed() {
    Telemetry.capture(.widgetIntro(action: browsing ? .browse : .dismiss))
    if browsing { router.open(.widgets(focus: .templates), in: .widgets) }
  }
}
