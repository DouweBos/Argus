#if DEBUG
  import AppKit

  /// The side panel's dock, for a driven build.
  /// `panelDock` (`dock`: right | bottom): what View → Panel Position does.
  /// `panelMaximize`: what the panel's Maximize button does, for the session on screen.
  /// `panelState`: the dock, whether the panel is open or maximized, the window's content size, and each
  /// terminal view's object id and frame, so a dock switch can be shown to keep the same views.
  @MainActor
  enum PanelDriver {
    static func run(_ command: [String: Any], window: NSWindow) -> [String: Any]? {
      guard let model = AppDelegate.current?.model else { return nil }
      switch command["op"] as? String {
      case "panelDock":
        guard let dock = (command["dock"] as? String).flatMap(PanelDock.init(rawValue:)) else { return ["error": "dock?"] }
        model.setPanelDock(dock, via: .menu)
        return state(model, window)
      case "panelMaximize":
        model.panels.toggleMaximized(model.route.sessionId)
        return state(model, window)
      case "panelState":
        return state(model, window)
      default:
        return nil
      }
    }

    private static func state(_ model: DesktopModel, _ window: NSWindow) -> [String: Any] {
      let session = model.route.sessionId
      let terminals = views(in: window.contentView).map { view in
        let frame = view.convert(view.bounds, to: nil)
        return "\(view.terminalId.prefix(8)) obj=\(ObjectIdentifier(view).hashValue) "
          + "x=\(Int(frame.minX)) y=\(Int(window.contentLayoutRect.height - frame.maxY)) "
          + "w=\(Int(frame.width)) h=\(Int(frame.height)) visible=\(!view.isHiddenOrHasHiddenAncestor)"
      }
      return [
        "dock": AppPreferences.shared.panelDock.rawValue, "open": model.panels.isOpen(session),
        "maximized": model.panels.isMaximized(session),
        "width": model.panels.width(session), "height": model.panels.height(session),
        "content": "\(Int(window.contentLayoutRect.width))x\(Int(window.contentLayoutRect.height))",
        "terminals": terminals,
      ]
    }

    private static func views(in view: NSView?) -> [ArgusTerminalView] {
      guard let view else { return [] }
      return (view as? ArgusTerminalView).map { [$0] } ?? view.subviews.flatMap { views(in: $0) }
    }
  }
#endif
