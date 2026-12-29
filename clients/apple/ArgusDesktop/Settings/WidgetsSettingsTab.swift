import ArgusCore
import ArgusUI
import SwiftUI

/// Settings › Widgets (`/widgets`): this computer's custom widgets, then the
/// templates. The Mac builds and manages them; macOS shows the iPhone's
/// Argus Custom widget on the desktop, so there is no Mac widget of its own.
struct WidgetsSettingsTab: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme

  private static let templatesAnchor = "templates"

  private var highlighted: String? {
    if case .widget(let id) = model.widgetsFocus { id } else { nil }
  }

  var body: some View {
    ScrollViewReader { proxy in
      SettingsPage {
        SettingsGroup(
          "Your widgets",
          footer: "Add one to your iPhone's Home Screen as Argus Custom; macOS can show it on the desktop too."
        ) {
          if !store.customWidgetsLoaded {
            Text("Reading widgets").font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
          } else if store.customWidgets.isEmpty {
            CustomWidgetsEmptyRow()
          } else {
            ForEach(store.customWidgets, id: \.id) { widget in
              CustomWidgetRow(
                widget: widget, refreshing: store.widgetsRefreshing.contains(widget.id), canControl: store.hasControl
              ) { act($0, on: widget) }
              .padding(SettingsLayout.rowPadding)
              .background(highlighted == widget.id ? theme.accentSoft : .clear)
              .settingsRowFlush()
              .id(widget.id)
            }
          }
        }
        if store.hasControl, !store.widgetTemplates.isEmpty {
          VStack(alignment: .leading, spacing: 8) {
            SettingsGroupTitle("Templates")
            WidgetTemplatesGrid(templates: store.widgetTemplates) { template in
              model.composeWidget(.template, templateId: template.id)
            }
          }
          .id(Self.templatesAnchor)
        }
        SettingsError(text: store.customWidgetsError)
      }
      .task(id: ScrollKey(focus: model.widgetsFocus, ready: store.customWidgetsLoaded && !store.widgetTemplates.isEmpty)) {
        guard store.customWidgetsLoaded else { return }
        try? await Task.sleep(for: .milliseconds(150))
        withAnimation {
          switch model.widgetsFocus {
          case .templates: proxy.scrollTo(Self.templatesAnchor, anchor: .top)
          case .widget(let id): proxy.scrollTo(id, anchor: .center)
          case nil: break
          }
        }
      }
    }
    .toolbar {
      if store.hasControl {
        ToolbarItem(placement: .primaryAction) {
          Button { model.composeWidget(.new) } label: { Label("New Widget", systemImage: Icon.plus) }
            .help("Describe a widget to the Assistant")
        }
      }
    }
    .task(id: store.connection == .ready) {
      guard store.connection == .ready else { return }
      async let widgets: Void = store.loadCustomWidgets()
      async let templates: Void = store.loadWidgetTemplates()
      _ = await (widgets, templates)
    }
    // A highlight is for the link that asked for it, not for the next visit.
    .onDisappear { model.widgetsFocus = nil }
  }

  private struct ScrollKey: Equatable {
    let focus: WidgetsFocus?
    let ready: Bool
  }

  private func act(_ action: CustomWidgetAction, on widget: ArgusProtocol.CustomWidget) {
    switch action {
    case .edit: model.composeWidget(.edit, widgetId: widget.id)
    case .fix: model.composeWidget(.fix, widgetId: widget.id)
    case .refresh: Task { await store.refreshCustomWidget(id: widget.id) }
    case .delete: Task { await store.deleteCustomWidget(id: widget.id) }
    }
  }
}
