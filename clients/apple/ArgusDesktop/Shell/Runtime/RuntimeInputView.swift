import AppKit
import SwiftUI

/// What a pointer, wheel or key on the runtime surface did, in the view's own
/// top-left coordinates.
enum RuntimeInput {
  enum Phase: Int {
    case down = 0
    case move = 1
    case up = 2
  }

  /// `clickCount` tells a double-click from a single one.
  case pointer(Phase, CGPoint, secondary: Bool, clickCount: Int = 1)
  /// Pointer motion with no button down; nil when it leaves. Only sent when asked for.
  case hover(CGPoint?)
  case wheel(CGPoint, deltaX: CGFloat, deltaY: CGFloat)
  /// `keyCode` is the macOS virtual keycode; modifier keys arrive as their own
  /// down/up from `flagsChanged`.
  case key(down: Bool, keyCode: Int, modifiers: Int, characters: String?)
  /// Committed text — typed, composed by an input method, or ⌘V from the Mac's clipboard.
  case text(String, fromClipboard: Bool)
}

/// A transparent AppKit surface over a device or browser picture that takes
/// the mouse and the keyboard. SwiftUI's gestures can't see key-ups, modifier
/// keys or the scroll wheel, and a picture has to own focus to type into it.
struct RuntimeInputView: NSViewRepresentable {
  var tracksHover = false
  /// Printable keys arrive as `.text` through the Mac's input methods, and ⌘V
  /// pastes the clipboard; navigation and control keys stay `.key`.
  var typesText = false
  /// Shown while the pointer rests; SwiftUI's `help` can't see through this view.
  var toolTip: String?
  let onInput: (RuntimeInput) -> Void

  func makeNSView(context: Context) -> InputNSView {
    let view = InputNSView()
    view.onInput = onInput
    view.tracksHover = tracksHover
    view.typesText = typesText
    return view
  }

  func updateNSView(_ view: InputNSView, context: Context) {
    view.onInput = onInput
    view.typesText = typesText
    view.toolTip = toolTip
    if view.tracksHover != tracksHover {
      view.tracksHover = tracksHover
      view.updateTrackingAreas()
    }
  }

  final class InputNSView: NSView {
    var onInput: ((RuntimeInput) -> Void)?
    private var lastDrag = Date.distantPast
    private var pressedModifiers: Set<UInt16> = []

    /// As the renderer's `DeviceStage`: ~60 drag samples a second is all the
    /// far end can redraw.
    private static let dragInterval: TimeInterval = 0.017

    var tracksHover = false

    override var isFlipped: Bool { true }

    override func updateTrackingAreas() {
      super.updateTrackingAreas()
      trackingAreas.forEach(removeTrackingArea)
      guard tracksHover else { return }
      addTrackingArea(
        NSTrackingArea(
          rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect],
          owner: self))
    }

    override func mouseMoved(with event: NSEvent) {
      onInput?(.hover(location(event)))
    }

    override func mouseExited(with event: NSEvent) {
      onInput?(.hover(nil))
    }
    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    private func location(_ event: NSEvent) -> CGPoint {
      convert(event.locationInWindow, from: nil)
    }

    override func mouseDown(with event: NSEvent) {
      window?.makeFirstResponder(self)
      onInput?(.pointer(.down, location(event), secondary: false, clickCount: event.clickCount))
    }

    override func mouseDragged(with event: NSEvent) {
      let now = Date()
      guard now.timeIntervalSince(lastDrag) >= Self.dragInterval else { return }
      lastDrag = now
      onInput?(.pointer(.move, location(event), secondary: false))
    }

    override func mouseUp(with event: NSEvent) {
      onInput?(.pointer(.up, location(event), secondary: false))
    }

    override func rightMouseDown(with event: NSEvent) {
      window?.makeFirstResponder(self)
      onInput?(.pointer(.down, location(event), secondary: true))
    }

    override func rightMouseUp(with event: NSEvent) {
      onInput?(.pointer(.up, location(event), secondary: true))
    }

    override func scrollWheel(with event: NSEvent) {
      // The web's wheel deltas: pixels, positive means scroll down.
      let scale: CGFloat = event.hasPreciseScrollingDeltas ? 1 : 16
      onInput?(
        .wheel(
          location(event), deltaX: -event.scrollingDeltaX * scale,
          deltaY: -event.scrollingDeltaY * scale))
    }

    override func keyDown(with event: NSEvent) {
      if typesText, !keysDown.contains(event.keyCode), RuntimeTextKeys.mayType(event) {
        // The input method decides: text comes back through `insertText`, anything else through `doCommand`.
        interpretingEvent = event
        interpretKeyEvents([event])
        interpretingEvent = nil
        return
      }
      guard !event.isARepeat else { return }
      keysDown.insert(event.keyCode)
      send(event, down: true)
    }

    override func keyUp(with event: NSEvent) {
      // A key that typed text sent no down, so it sends no up.
      guard !typesText || keysDown.remove(event.keyCode) != nil else { return }
      send(event, down: false)
    }

    /// ⌘-combos belong to the app's menus, except ⌘⇧H — the simulator's own
    /// Home shortcut, as in the desktop app — and ⌘V, which pastes the Mac's
    /// clipboard into a device that takes text.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
      guard window?.firstResponder === self else { return false }
      let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
      if typesText, flags == .command, event.charactersIgnoringModifiers?.lowercased() == "v" {
        paste(nil)
        return true
      }
      if flags == [.command, .shift], event.charactersIgnoringModifiers?.lowercased() == "h" {
        send(event, down: true)
        send(event, down: false)
        return true
      }
      return false
    }

    override func flagsChanged(with event: NSEvent) {
      let code = event.keyCode
      let down = !pressedModifiers.contains(code)
      if down { pressedModifiers.insert(code) } else { pressedModifiers.remove(code) }
      onInput?(
        .key(
          down: down, keyCode: Int(code), modifiers: Int(event.modifierFlags.rawValue),
          characters: nil))
    }

    override func resignFirstResponder() -> Bool {
      pressedModifiers.removeAll()
      keysDown.removeAll()
      inputContext?.discardMarkedText()
      markedText = ""
      return super.resignFirstResponder()
    }

    @objc func paste(_ sender: Any?) {
      guard typesText, let text = NSPasteboard.general.string(forType: .string), !text.isEmpty else { return }
      onInput?(.text(text, fromClipboard: true))
    }

    // MARK: Text

    var typesText = false
    /// Keys sent down as keycodes, so their ups follow.
    private var keysDown: Set<UInt16> = []
    private var interpretingEvent: NSEvent?
    private var markedText = ""

    /// A key the input method didn't turn into text goes to the device as a key press.
    override func doCommand(by selector: Selector) {
      guard let event = interpretingEvent, !event.isARepeat else { return }
      keysDown.insert(event.keyCode)
      send(event, down: true)
    }

    private func send(_ event: NSEvent, down: Bool) {
      onInput?(
        .key(
          down: down, keyCode: Int(event.keyCode), modifiers: Int(event.modifierFlags.rawValue),
          characters: event.characters))
    }
  }
}

extension RuntimeInputView.InputNSView: @preconcurrency NSTextInputClient {
  func insertText(_ string: Any, replacementRange: NSRange) {
    markedText = ""
    let text = (string as? NSAttributedString)?.string ?? (string as? String) ?? ""
    guard !text.isEmpty else { return }
    onInput?(.text(text, fromClipboard: false))
  }

  /// The composition stays here, unshown, until the input method commits it.
  func setMarkedText(_ string: Any, selectedRange: NSRange, replacementRange: NSRange) {
    markedText = (string as? NSAttributedString)?.string ?? (string as? String) ?? ""
  }

  func unmarkText() {
    let text = markedText
    markedText = ""
    if !text.isEmpty { onInput?(.text(text, fromClipboard: false)) }
  }

  func selectedRange() -> NSRange { NSRange(location: markedText.utf16.count, length: 0) }

  func markedRange() -> NSRange {
    markedText.isEmpty ? NSRange(location: NSNotFound, length: 0) : NSRange(location: 0, length: markedText.utf16.count)
  }

  func hasMarkedText() -> Bool { !markedText.isEmpty }

  func attributedSubstring(forProposedRange range: NSRange, actualRange: NSRangePointer?) -> NSAttributedString? { nil }

  func validAttributesForMarkedText() -> [NSAttributedString.Key] { [] }

  /// Candidate windows open under the bottom of the picture.
  func firstRect(forCharacterRange range: NSRange, actualRange: NSRangePointer?) -> NSRect {
    guard let window else { return .zero }
    let local = NSRect(x: bounds.midX, y: bounds.maxY, width: 0, height: 0)
    return window.convertToScreen(convert(local, to: nil))
  }

  func characterIndex(for point: NSPoint) -> Int { NSNotFound }
}

/// Which key presses may type text: everything but navigation, editing and
/// function keys, and chords with ⌃ or ⌘ (⌥ composes characters, so it stays).
enum RuntimeTextKeys {
  /// Return, Tab, Delete, Escape, keypad Enter.
  private static let controlKeys: Set<UInt16> = [36, 48, 51, 53, 76]

  static func mayType(_ event: NSEvent) -> Bool {
    let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
    if !flags.isDisjoint(with: [.command, .control, .function]) { return false }
    return !controlKeys.contains(event.keyCode)
  }
}
