#if DEBUG
  import AppKit

  /// The side panel's dock, for a driven build.
  /// `panelDock` (`dock`: right | bottom): what View → Panel Position does.
  /// `panelMaximize`: what the panel's Maximize button does, for the session on screen.
  /// `windowSize` (`width`, `height`): resizes the window's content, to see what gives way.
  /// `panelState`: the dock, whether the panel is open or maximized, the window's content size, and each
  /// terminal view's object id and frame, so a dock switch can be shown to keep the same views.
  /// `panelDrag` (`x`, `y`: the divider, top-left window coordinates; `dx`, `dy`: how far; `steps`): a
  /// mouse drag of the divider through the window, one step a frame. SwiftUI only starts a gesture in the
  /// key window, so click the window once first (a driven window isn't key until someone does).
  /// `panelDragSamples` answers the front terminal's extent along the drag after each step, to see whether
  /// the divider follows the mouse or jitters, and `moved` how far the divider under the pointer has gone,
  /// for any split (the git view's too), from its "Resize" accessibility element. `splitHandles` lists
  /// every divider's centre in top-left window coordinates, to aim a `panelDrag` at one.
  @MainActor
  enum PanelDriver {
    private static var samples: [Int] = []
    /// How far the dragged divider (the "Resize" element nearest the pointer) has moved along the drag.
    private static var moved: [Int] = []
    private static var dragging = false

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
      case "windowSize":
        // A window resize as dragging its edge would make it, down to the window's minimum.
        let size = window.contentLayoutRect.size
        window.setContentSize(
          NSSize(width: command["width"] as? Double ?? size.width, height: command["height"] as? Double ?? size.height))
        return state(model, window)
      case "panelDrag":
        guard let x = command["x"] as? Double, let y = command["y"] as? Double else { return ["error": "x, y?"] }
        drag(
          from: NSPoint(x: x, y: window.frame.height - y), dx: command["dx"] as? Double ?? 0,
          dy: command["dy"] as? Double ?? 0, steps: command["steps"] as? Int ?? 30, in: window)
        return ["ok": true]
      case "splitHandles":
        // Every divider's centre, in top-left window coordinates, and whether it runs up and down.
        return [
          "handles": resizeHandles(in: window).map { frame -> String in
            let rect = window.convertFromScreen(frame)
            return "x=\(Int(rect.midX)) y=\(Int(window.frame.height - rect.midY)) "
              + "\(frame.height > frame.width ? "vertical" : "horizontal") h=\(Int(frame.height)) w=\(Int(frame.width))"
          }
        ]
      case "panelDragSamples":
        return ["dragging": dragging, "samples": samples, "moved": moved]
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
        "terminals": terminals, "key": window.isKeyWindow, "active": NSApp.isActive,
      ]
    }

    /// Down, a drag a frame apart, then up, through the window as a mouse would send them.
    private static func drag(from start: NSPoint, dx: Double, dy: Double, steps: Int, in window: NSWindow) {
      samples = []
      moved = []
      dragging = true
      let vertical = dy != 0
      var handleStart: CGFloat?
      /// The divider nearest the pointer along the drag's axis, among those spanning it across, in screen points.
      func handle(near pointer: NSPoint) -> CGFloat? {
        let screen = window.convertPoint(toScreen: pointer)
        let at = vertical ? screen.y : screen.x
        return resizeHandles(in: window)
          .filter { vertical ? ($0.minX...$0.maxX).contains(screen.x) : ($0.minY...$0.maxY).contains(screen.y) }
          .map { vertical ? $0.midY : $0.midX }
          .min { abs($0 - at) < abs($1 - at) }
      }
      handleStart = handle(near: start)
      func send(_ type: NSEvent.EventType, _ point: NSPoint) {
        guard
          let event = NSEvent.mouseEvent(
            with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
            windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)
        else { return }
        window.sendEvent(event)
      }
      func sample(_ pointer: NSPoint) {
        if let view = views(in: window.contentView).first(where: { !$0.isHiddenOrHasHiddenAncestor }) {
          samples.append(Int((vertical ? view.frame.height : view.frame.width).rounded()))
        }
        if let handleStart, let now = handle(near: pointer) {
          // Screen y grows upwards; report movement in the drag's own direction (down / right positive).
          moved.append(Int((vertical ? handleStart - now : now - handleStart).rounded()))
        }
      }
      send(.leftMouseDown, start)
      for step in 1...max(steps, 1) {
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(16 * step)) {
          let t = Double(step) / Double(max(steps, 1))
          let pointer = NSPoint(x: start.x + dx * t, y: start.y - dy * t)
          send(.leftMouseDragged, pointer)
          // After SwiftUI has laid the step out.
          DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(8)) { sample(pointer) }
          if step == max(steps, 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(30)) {
              send(.leftMouseUp, NSPoint(x: start.x + dx, y: start.y - dy))
              dragging = false
            }
          }
        }
      }
    }

    /// Every split divider's frame on screen, from its "Resize" accessibility element.
    private static func resizeHandles(in window: NSWindow) -> [NSRect] {
      func walk(_ element: Any?, depth: Int) -> [NSRect] {
        guard depth < 40 else { return [] }
        let children = ((element as AnyObject?)?.accessibilityChildren?() ?? nil) ?? []
        return children.flatMap { child -> [NSRect] in
          let object = child as AnyObject
          let label = (object.accessibilityLabel?() ?? nil) ?? ""
          let own = label == "Resize" ? [object.accessibilityFrame?() ?? .zero] : []
          return own + walk(child, depth: depth + 1)
        }
      }
      return walk(window, depth: 0)
    }

    private static func views(in view: NSView?) -> [ArgusTerminalView] {
      guard let view else { return [] }
      return (view as? ArgusTerminalView).map { [$0] } ?? view.subviews.flatMap { views(in: $0) }
    }
  }
#endif
