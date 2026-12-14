# MCP app

The app an MCP tool ships (MCP Apps: a view the tool names in `_meta.ui.resourceUri`), shown under that tool's call in the transcript. It's display-only: it shows what the tool was asked and what it returned, and can't act.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Tool call card](tool-call-card.md)

## Anatomy

Status: observed

1. **The app** — the server's HTML view, full width directly under the tool call card, 6 points below it, with the card's corner radius.
2. **Border** — the card's subtle border around the app, unless the server asks for none (`prefersBorder: false`).

## States

Status: observed

| State                      | What shows                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| Not an MCP tool, or no app | The card alone                                                                           |
| Loading                    | The card alone until the app's HTML arrives; nothing reserves space                      |
| Call running               | The app, told the tool's input; it shows whatever it shows while waiting                 |
| Call done                  | The app, told the input and then the result                                              |
| Call failed                | The app, told the result as an error                                                     |
| Waiting for permission     | The card alone; the app appears once the call is allowed                                 |
| Server unreachable         | The card alone; nothing tells the user an app was missed                                 |
| Turned off in Settings     | The card alone                                                                           |
| Height                     | 240 points until the app reports its height, then that height, kept within 40–720 points |

## Rules

Status: observed

- [Mac] [iPhone] Given a finished call to an MCP tool whose server ships an app, when the transcript shows it, then the app shows under the card with the tool's input and result. story `transcript/mcp-app`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an app that asks to call a tool, open a link, send a message or anything else, when it asks, then Argus refuses with "Argus shows this app read-only" and nothing happens. test `McpAppBridgeTests.swift#refusesCalls` test `McpAppBridgeTest.kt#refusesCalls`
- [Mac] [iPhone] Given an app, when it loads, then it reaches only the origins its server declared for it, and nothing at all when the server declared none. test `McpAppBridgeTests.swift#policy`
- [Mac] [iPhone] Given an app, when it tries to navigate or open a window, then it stays where it is. no coverage: navigation isn't driven in a test
- [Mac] Given the same tool called many times in a chat, when the transcript shows the calls, then the server is asked for the app once (per ten minutes on the host). test `mcpAppForTool.test.ts#asks the server once, then answers from the cache`
- [Mac] Given MCP Apps turned off in Settings → MCP, when a tool with an app is called, then no app shows. test `mcpAppForTool.test.ts#is null for tools without a view, other servers and when turned off`
- [Mac] [iPhone] [Android] [Windows/Linux] Given the app reports its size, when it does, then the app is that tall within 40–720 points. test `McpAppBridgeTests.swift#resize` test `McpAppBridgeTest.kt#resize`
- Apps come from the servers configured in Argus (Settings → MCP), in `~/.claude.json` and in the project's `.mcp.json`. Argus asks the server itself, over a short connection of its own; the agent's connection is the agent's.
- Plugin servers and SSE servers show no app yet.

## Interactions

Status: observed

- [Mac] [iPhone] Given an app, when the user clicks, taps, scrolls or types inside it, then the app handles it like a web page. no coverage: input inside a web view isn't driven in a test

## Platform notes

Status: observed

- **iPhone:** a view without its own viewport setting is laid out at the phone's width rather than a desktop page's.
- **Windows/Linux:** the app runs in the embedded Chromium the browser panel uses. It's a heavyweight view, so it can't be clipped to the card's corners and may draw over its neighbours while scrolling. The setting is under Settings → Agents, since that app has no MCP page.
- **Web:** the app runs in a sandboxed frame with scripts only, so the page can't measure an app that never reports its size; it stays 240 points.
- **Android, Windows/Linux:** neither web view has a throwaway data store; Android turns DOM storage off and refuses third-party cookies, Windows/Linux uses the browser's shared profile at a single origin for every app.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                                                                                                                                                |
| ------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mac           | Leads   |                                                                                                                                                                                      |
| iPhone        | Leads   |                                                                                                                                                                                      |
| iPad          | Matches | Same view as the iPhone                                                                                                                                                              |
| Windows/Linux | Drift   | Embedded Chromium: it ignores the rounded corners and can draw over the header or composer while scrolling; storage is shared at one origin, not thrown away; not yet seen on screen |
| Android       | Drift   | DOM storage off and third-party cookies refused instead of a throwaway store; not yet seen on screen                                                                                 |
| Web           | Drift   | A sandboxed frame; an app that never reports its size stays 240 points, since the page can't measure it                                                                              |

## Open questions

- Should an app be allowed to call its own server's tools back, after the user approves each call? Owner: @DouweBos
- Should a server that couldn't be reached say so under the card? Owner: @DouweBos

## Implementations

- Android: `clients/android/ui/src/androidMain/kotlin/dev/houwert/argus/ui/transcript/mcpapps/McpAppWebView.android.kt` (shared bridge and page: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/mcpapps/`)
- Windows/Linux: `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/transcript/mcpapps/McpAppWebView.desktop.kt`
- Web: `packages/peacock/src/components/McpAppFrame/McpAppFrame.tsx` (under the card from `clients/argus-web/src/ui/transcript/McpAppSlot.tsx`)
- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/McpApps/McpAppView.swift` (host: `packages/host/src/services/mcp/apps/mcpApps.ts`)
