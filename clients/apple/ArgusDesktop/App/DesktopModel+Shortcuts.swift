import AppKit
import ArgusCore
import ArgusKit
import SwiftUI
import WebKit

extension DesktopModel {
  /// The session on screen, if it has a repository to act on.
  var gitSession: RemoteSession? {
    guard let id = route.sessionId, let session = session(id), session.status == .ready, !session.isOutsideProjects
    else { return nil }
    return session
  }

  /// Where the menus' keys go; the first responder isn't observable, so `focus` is left out.
  var shortcutContext: ShortcutContext {
    ShortcutContext(
      takesKeys: KeyWindow.shared.takesCommands,
      hasRepository: gitSession != nil,
      inCode: sessionPanel == .code,
      gitInFront: sessionPanel == .git,
      inPullRequests: route.gitView == .pullRequests,
      diffTabFocused: diffTabFocused,
      editorFocused: codeEditorFocused,
      paletteOpen: palette.isPresented)
  }

  func shortcutContext(in window: NSWindow) -> ShortcutContext {
    var context = shortcutContext
    let composing = (window.firstResponder as? NSTextInputClient)?.hasMarkedText() == true
    context.takesKeys =
      window.identifier?.rawValue.hasPrefix("main") == true && window.attachedSheet == nil
      && NSApp.modalWindow == nil && !composing
    if window.firstResponder is NSTextInputClient {
      let inMessage = route.sessionId.flatMap(git.workspace)?.commitMessageFocused == true
      context.focus = inMessage ? .commitMessage : .text
    }
    return context
  }

  /// The key a menu item shows for `command`: unless another command takes that key here, so
  /// one item binds each key at a time. Greyed-out items keep theirs, so the menus list them.
  func menuShortcut(_ command: ShortcutCommand) -> KeyboardShortcut? {
    let keymap = AppPreferences.shared.shortcutKeymap
    guard let chord = keymap.chord(for: command) else { return nil }
    let context = shortcutContext
    let winner = keymap.command(for: chord, in: context.scopes)
    if let routed = command.routed, winner != nil {
      return ShortcutRouter.resolve(chord, context, keymap) == routed ? chord.keyboardShortcut : nil
    }
    return winner == nil || winner == command.id ? chord.keyboardShortcut : nil
  }

  /// Hands `command`'s key, when that's what was pressed, to the focused editable text, which
  /// menus otherwise take first. False for a menu click or Return from keyboard menu navigation.
  func forwardKeyToFocusedText(_ command: ShortcutCommand) -> Bool {
    guard let event = NSApp.currentEvent, let pressed = KeyChord(event: event),
      pressed == AppPreferences.shared.shortcutKeymap.chord(for: command),
      let responder = (event.window ?? NSApp.keyWindow)?.firstResponder,
      Self.editsText(responder)
    else { return false }
    responder.keyDown(with: event)
    return true
  }

  /// An editable text view (a field's editor included), a terminal or the code editor. Read-only
  /// text and web views, which are text input clients whether or not a field has focus, don't count.
  static func editsText(_ responder: NSResponder) -> Bool {
    if let text = responder as? NSTextView { return text.isEditable }
    if responder is WKWebView { return false }
    return responder is NSTextInputClient
  }

  /// Whether `command`'s key runs it here.
  func binds(_ command: ShortcutCommand) -> Bool { menuShortcut(command) != nil }

  func run(_ resolution: ShortcutRouter.Resolution) {
    switch resolution {
    case .git(let action): runGitCommand(action, via: .shortcut)
    case .commandPalette: toggleCommandPalette()
    case .findInFiles: activeCodeSession?.findInFiles()
    case .toggleNavigator: activeCodeSession?.navigatorVisible.toggle()
    case .toggleProblems: toggleProblems()
    case .saveAll:
      guard let code = activeCodeSession else { return }
      Task { _ = await code.saveAll() }
    case .pass: break
    }
  }

  func toggleCommandPalette() {
    if palette.isPresented { palette.isPresented = false } else { palette.present() }
  }

  func toggleProblems() {
    guard let code = activeCodeSession else { return }
    languages.client(code.sessionId).problemsExpanded.toggle()
  }
}
