import ArgusKit
import Foundation

/// The computer's custom widgets, over `widgets.*`: the host stores and
/// refreshes them, the Assistant builds them, every client lists the same ones.
extension HostStore {
  private typealias Methods = ArgusProtocol.Methods

  public func customWidget(id: String) -> ArgusProtocol.CustomWidget? {
    customWidgets.first { $0.id == id }
  }

  public func loadCustomWidgets() async {
    guard let backend else { return }
    do {
      applyCustomWidgets(try await backend.request(Methods.WidgetsList.self, .init()).widgets)
      customWidgetsError = nil
    } catch {
      guard !Self.isQuiet(error) else { return }
      customWidgetsError = "Couldn't read widgets — \(Self.describe(error))"
      hooks.errorReported(error, "widgets")
    }
  }

  public func loadWidgetTemplates() async {
    guard let backend,
      let result = try? await backend.request(Methods.WidgetsTemplates.self, .init())
    else { return }
    widgetTemplates = result.templates
  }

  /// Runs its source now; the result also arrives as `widgets.changed`.
  public func refreshCustomWidget(id: String) async {
    guard let backend, !widgetsRefreshing.contains(id) else { return }
    widgetsRefreshing.insert(id)
    defer { widgetsRefreshing.remove(id) }
    do {
      upsertCustomWidget(try await backend.request(Methods.WidgetsRefresh.self, .init(widgetId: id)).widget)
    } catch {
      report(error, scope: "widgets")
    }
  }

  public func deleteCustomWidget(id: String) async {
    guard let backend else { return }
    do {
      _ = try await backend.request(Methods.WidgetsDelete.self, .init(widgetId: id))
      customWidgets.removeAll { $0.id == id }
    } catch {
      report(error, scope: "widgets")
    }
  }

  /// Opens the Assistant with the building prompt in its composer, not sent; the
  /// caller then shows the chat. Nil when the host couldn't.
  @discardableResult
  public func composeWidget(
    _ intent: ArgusProtocol.WidgetComposeIntent, templateId: String? = nil, widgetId: String? = nil
  ) async -> ArgusProtocol.OpenedAssistant? {
    guard let backend else { return nil }
    assistantOpenError = nil
    do {
      let opened = try await backend.request(
        Methods.WidgetsCompose.self,
        .init(client: .current, intent: intent, templateId: templateId, widgetId: widgetId))
      assistant = opened
      await loadAssistantChanges()
      return opened
    } catch {
      report(error, scope: "widgets")
      return nil
    }
  }

  func applyCustomWidgets(_ widgets: [ArgusProtocol.CustomWidget]) {
    customWidgets = widgets.sorted { $0.createdAt > $1.createdAt }
    customWidgetsLoaded = true
  }

  private func upsertCustomWidget(_ widget: ArgusProtocol.CustomWidget) {
    if let index = customWidgets.firstIndex(where: { $0.id == widget.id }) {
      customWidgets[index] = widget
    } else {
      applyCustomWidgets(customWidgets + [widget])
    }
  }
}
