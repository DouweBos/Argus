# Custom widgets

Home Screen widgets the user describes in a sentence and an agent builds: open PRs waiting on them, CI on main, a release countdown, this week's agent spend. The widget is generic (a layout of a few primitives fed by a data source the host refreshes); the intro, templates and examples are about engineering work. Introduced by a one-time sheet on the phones and managed under Widgets.

**Level:** composite<br>
**Leads:** iPhone (the widget and intro), Mac (building and managing)<br>
**Uses:** [Assistant](assistant.md)<br>
**Used by:** —

## Anatomy

Status: confirmed by @douwe in conversation, 2026-12-19

### Intro sheet

1. **Hero** — a tilted collage of real template widgets rendered by the widget renderer with fixture data (not a picture): "argus · 4 PRs to review", "CI main · passing", "v0.94 ships in 3 days", "Agent spend · $42 this week", "Crash-free 99.6%", "Cycle 31 · 9 left". Close (×) on top of it.
2. **Beta** badge.
3. **Title** — "Make your own widgets". **Subtitle** — "Put what you check every day on your Home Screen."
4. **Three rows**, icon + line:
   - pull request icon — "Open PRs, CI on main, release countdowns"
   - plug icon — "Data from GitHub, Linear, PostHog and your own scripts"
   - palette icon — "Any color or layout you ask for"
5. **Browse templates** (primary), **Not now** (secondary).

### Widgets screen (`/widgets`)

1. **Your widgets** — one row per widget: a small live preview, its title, the data source's kind (GitHub, Linear, script…) and when it last refreshed; trailing menu (Edit, Refresh now, Delete). Failed refreshes show a warning caption instead of the time.
2. **Templates** — a grid of template cards (preview + one-line description). Tapping one opens its chat.
3. **Toolbar** — New widget (+), which opens a chat with an empty prompt.

### Building chat

A chat with the Assistant, seeded with the template's prompt ("A small widget listing my open PRs on argus that wait for my review, newest first"). The agent writes the widget through its widget tools; each version shows as a preview card in the transcript (small, medium, large), with Add to Home Screen instructions on the phones and Undo on the card.

### The widget

One OS widget kind, "Argus Custom", configurable: the user picks which custom widget it shows (iOS widget intent, Android configuration activity). Sizes: small, medium, large. Tapping it opens the link the widget defines (the PR list, the CI run, the session) or, without one, the widget's row on the Widgets screen.

## Definition

Status: confirmed by @douwe in conversation, 2026-12-19

A widget is stored by the host, machine-local, like automations; it belongs to that computer, and the phones list each computer's widgets apart:

- **Title, accent color, sizes it supports.**
- **Layout** — a tree of primitives: `stack` (vertical/horizontal), `text` (title/body/caption/mono), `metric` (big number + unit + delta), `list` (rows of title, caption, trailing badge, link), `progress` (bar or ring), `sparkline`, `badge` (status color: ok/warn/fail/neutral), `countdown` (to a date, rendered by the OS so it ticks without refreshes), `spacer`. Values bind to fields of the data (`{{ prs.length }}`), so the layout never changes on refresh.
- **Data source** — one of: a shell command run in a project's root that prints JSON (`gh pr list --json …`), which the user approves once in the building chat before it ever runs unattended, an MCP connector the host already has (Linear, PostHog, Figma), or Argus's own data (sessions, agents, usage, automations). Or none (a static countdown).
- **Refresh** — every 15 minutes by default, 5 at the least, or only when asked.

## States

Status: confirmed by @douwe in conversation, 2026-12-19

| State                                   | What shows                                                                                                                          |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Intro never seen, phone paired          | The intro sheet once, over Home, after the next launch                                                                              |
| No widgets                              | Widgets screen: an empty Your widgets with "Pick a template or describe one", then Templates                                        |
| Widget refreshing                       | Its last values; the row's caption "Refreshing"                                                                                     |
| Refresh failed                          | The OS widget keeps the last values with a small warning dot; the row says "Couldn't refresh · 2h ago" and Edit offers "Ask to fix" |
| Computer offline                        | The OS widget keeps the last values, dimmed after an hour (same as the existing widgets)                                            |
| Widget deleted while on the Home Screen | The OS widget shows "Widget removed" and opens the Widgets screen                                                                   |
| Phone without control                   | Templates and New widget are hidden; existing widgets still show and refresh                                                        |

## Rules

Status: confirmed by @douwe in conversation, 2026-12-19

- [iPhone] [Android] Given the user has never seen the intro, when the app opens paired with control, then the intro sheet shows once; Not now or × never shows it again. no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a widget, when the host refreshes it, then it runs the data source on the host (never on the phone) and sends the phones only the bound values. no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a new or changed shell command, when the agent saves the widget, then the chat asks the user to approve that exact command; until approved the widget doesn't refresh, and any later change to the command asks again. no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a data source command, when it runs longer than 30 s or prints something that isn't JSON, then the refresh fails and the last values stay. no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a widget change by the agent, when it lands, then the transcript shows the preview with Undo, as every Assistant change does. no coverage: proposed
- [iPhone] [Android] Given a refreshed widget, when the phone is not connected, then a silent push carries the new values so the Home Screen updates without opening the app. no coverage: proposed

## Interactions

Status: confirmed by @douwe in conversation, 2026-12-19

- [iPhone] [Android] Given the intro sheet, when the user taps Browse templates, then it closes and `/widgets` opens scrolled to Templates. no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a template, when the user taps it, then a building chat opens with its prompt filled in but not sent, so it can be tailored first ("…on argus and peacock"). no coverage: proposed
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a widget row, when the user picks Edit, then its building chat opens again with the agent's earlier context. no coverage: proposed

## Templates

Status: confirmed by @douwe in conversation, 2026-12-19

| Template            | Shows                                     | Source        |
| ------------------- | ----------------------------------------- | ------------- |
| PRs to review       | Count + newest PRs waiting on your review | GitHub (`gh`) |
| My open PRs         | Your PRs with check and review state      | GitHub (`gh`) |
| CI on main          | Last run's status per workflow            | GitHub (`gh`) |
| Release countdown   | Days to the next release date, version    | none          |
| Cycle progress      | Linear cycle: done / left, at-risk issues | Linear        |
| Crash-free sessions | Rate + 7-day sparkline                    | PostHog       |
| Agent spend         | This week's usage across accounts         | Argus         |
| Agents at work      | Running and waiting agents per project    | Argus         |
| On-call             | Who is on call, until when                | script        |

## Platform notes

Status: confirmed by @douwe in conversation, 2026-12-19

- **Mac:** builds and manages widgets in Settings › Widgets and the Assistant; no desktop widget extension of its own, since macOS already shows iPhone widgets on the Mac's desktop.
- **Windows/Linux:** builds and manages them; no OS widget surface to put them on.
- **Web:** none; building needs the Assistant's control tier and the web has no widget surface.

## Conformance

Status: confirmed by @douwe in conversation, 2026-12-19

| Platform      | Status         | Notes             |
| ------------- | -------------- | ----------------- |
| Mac           | Missing        |                   |
| iPhone        | Missing        |                   |
| iPad          | Missing        |                   |
| Windows/Linux | Missing        |                   |
| Android       | Missing        |                   |
| Web           | Not applicable | No widget surface |

## Decisions

Status: confirmed by @douwe in conversation, 2026-12-19

- Shell commands are approved once in the chat; a changed command asks again. (confirmed by @douwe)
- Widgets are per computer. (confirmed by @douwe)
- The Mac relies on macOS showing iPhone widgets; no Mac widget extension for now. (confirmed by @douwe)
