# Back and forward

The main window keeps a list of the screens you visited, like a browser tab, and steps back and forward through it from the toolbar's chevrons, the Go menu, the keyboard and the mouse.

**Level:** composite<br>
**Leads:** Mac<br>
**Uses:** none<br>
**Used by:** none yet

## Anatomy

Status: observed

1. **Toolbar chevrons**: back and forward at the leading edge of the title bar, each disabled while its list is empty.
2. **Go menu**: Back (⌘[) and Forward (⌘]), as `spec/shortcuts.md` gives the keys.
3. **Mouse**: a mouse's side buttons, and the swipes a mouse utility sends for them.

## States

Status: observed

| State          | What shows                                         |
| -------------- | -------------------------------------------------- |
| Nothing behind | The back chevron and Go → Back are disabled.       |
| Nothing ahead  | The forward chevron and Go → Forward are disabled. |

## Rules

Status: observed

- [Mac] Given a step back, when the user navigates somewhere new, then the forward list is dropped, as in a browser. test `NavigationHistoryTests.swift#backAndForward`
- [Mac] Given the main window, when the user presses a mouse's back or forward side button (buttons 3 and 4), then it goes back or forward. test `NavigationHistoryTests.swift#inputs`
- [Mac] Given the code view, when the user presses ⌃- or ⌃⇧-, then it goes back or forward, as in VS Code. test `NavigationHistoryTests.swift#inputs`
- [Mac] Given Settings, a pop-out window or an open sheet, when the user presses a side button, then nothing moves: history is the main window's. no coverage: the gallery has no windows to click in

### Mouse utilities and Windows/Linux

Status: confirmed by @douwe in conversation 2026-12-18

- [Mac] Given a mouse utility like Logi Options+ that sends the side buttons as swipes, when the user presses back or forward, then it goes back or forward; a trackpad's three-finger swipe does the same. test `NavigationHistoryTests.swift#swipes`
- [Windows/Linux] Given the main window, when the user presses a mouse's back or forward side button, then it goes back or forward. test `MouseHistoryTest.kt#sideButtonsStepBackAndForward`

## Interactions

Status: observed

- [Mac] [Windows/Linux] Given a list behind the current screen, when the user clicks the back chevron, then the previous screen shows. no coverage: the gallery doesn't click
- [Web] Given a browser, when the user presses back or forward (the browser's buttons, keys or mouse side buttons), then the app moves through its routes, since every screen change is a browser history entry. no coverage: the web has no browser test of history

## Platform notes

Status: observed

- **iPhone, iPad, Android:** navigation is the system's back stack (swipe from the edge, the back button), so there is no forward list.
- **Web:** the browser's own history is the list, so the browser's buttons, keys and mouse buttons all work without Argus handling them.

## Conformance

Status: observed

| Platform      | Status         | Notes                                                                 |
| ------------- | -------------- | --------------------------------------------------------------------- |
| Mac           | Leads          |                                                                       |
| iPhone        | Not applicable | The system navigation stack is the history; there is no forward list. |
| iPad          | Not applicable | The system navigation stack is the history; there is no forward list. |
| Windows/Linux | Matches        | Chevrons, the Go menu and the mouse side buttons.                     |
| Android       | Not applicable | The system back stack is the history; there is no forward list.       |
| Web           | Matches        | The browser's own history.                                            |

## Open questions

- None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/App/NavigationHistory.swift`, `clients/apple/ArgusDesktop/App/DesktopModel+Navigation.swift`, `clients/apple/ArgusDesktop/Shell/HistoryButtons.swift`, `clients/apple/ArgusDesktop/Platform/HistoryInput.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/NavigationHistory.kt`, `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/window/MouseHistory.kt`
- Web: `clients/argus-web/src/routing/router.ts`
