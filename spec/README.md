# Specs

Living documents describing how Argus's features look and behave, state by state, on every platform. They are the source of truth for UX: when two platforms disagree, the spec decides, and when the spec is silent, the leading platforms decide and the spec gets written.

## Leading platforms

**Argus for Mac** (desktop) and **the iPhone app** (phone) lead the UX. Every other platform follows them:

| Platform                | Follows                                        |
| ----------------------- | ---------------------------------------------- |
| Argus for Windows/Linux | Mac                                            |
| iPad                    | Mac where it shows a sidebar, iPhone elsewhere |
| Android                 | iPhone                                         |
| Web client              | Mac                                            |

A spec describes the leading platform's behaviour. A follower may differ only where the spec says so (a platform note), never by accident.

## Levels

- **Components** (`components/`) — one reusable piece: a row, a header, a badge. What it shows for each state of its data.
- **Composites** (`composites/`) — higher-order pieces built from components: a sidebar, a list, a screen. Which components they place, in what order, and how the arrangement changes with state.

A composite refers to its components instead of restating them, and specs link to each other freely (`[Session row](../components/session-row.md)`).

## Writing a spec

Copy [`_template.md`](_template.md). Keep it about what the user sees and does, not how it's built: no type names, file paths only under Implementations. `pnpm lint:specs` (part of `pnpm lint`) checks every rule below.

### Sections

Exactly these `##` sections, in this order (`###` subsections are free). Write "Not applicable." under one that doesn't apply, with the reason.

1. **Anatomy** — what it's made of, in order.
2. **States** — a table per aspect: each state the data can be in and exactly what shows. If a state is missing, platforms will each invent one.
3. **Rules** — the invariants that hold in every state, as tagged lines.
4. **Interactions** — what clicks, taps, menus and keys do, as tagged lines.
5. **Platform notes** — the deliberate differences, each with its reason.
6. **Conformance** — one row per platform: Leads, Matches, Drift, Missing, Not applicable or Unverified. Drift and Not applicable say what in the notes. Known drift is written down, not hidden; fixing it flips the row.
7. **Open questions** — what nobody has decided yet, each with who can answer it.
8. **Implementations** — where each platform builds it; the paths must exist.

### Tagged lines and their proof

Anything a test or a look at the app could check is a line tagged with the platforms it holds on, written as Given/when/then, ending in its proof:

```markdown
- [Mac] [iPad] Given a session that needs you, when the sidebar shows, then it is listed under Needs you and in its project. story `sessions/sidebar`
- [Mac] [iPhone] Given a snoozed session that needs you, when the list is triaged, then it shows as needing you. test `SessionTriageTests.swift#needingYouOutranksASnoozeAndDone`
- [Mac] Given a session listed twice, when the user presses ↓, then it is visited once. no coverage: keyboard steps aren't tested yet
```

The tags are `[Mac]`, `[iPhone]`, `[iPad]`, `[Windows/Linux]`, `[Android]`, `[Web]`. The proof is a gallery story id (`` story `id` ``, from the Mac's, the iPhone's or Android's gallery), a test file with an optional test name (`` test `File#name` ``), or `no coverage: <reason>`. Untagged bullets are plain facts and need no proof. The States tables describe appearance and need none either; the gallery stories that show them are cited from Rules or Interactions.

### Status

Every section but Open questions and Implementations starts with a `Status:` line, so readers know what has been signed off:

- `Status: observed` — read from the code or seen in the running app; not yet agreed as intended. A backfill starts here, and it may record today's bugs.
- `Status: confirmed by @name in 1a2b3c4` — the engineer agreed this is the intended UX. Name who, and where (a commit, a PR, a conversation).

One line that differs from its section gets a trailing `(observed)` or `(confirmed by @name)`. A guess is neither: it goes under Open questions.

## Workflow

1. **Spec first.** Before building a feature or changing a specced one's UX, write or update its spec: anatomy, every state, rules, interactions.
2. **Confirm with the engineer.** Show them the spec (or the diff to it) and get a yes on the UX before writing code; the sections they agree to become `confirmed by`. Questions about the UX are settled in the spec, not in the implementation.
3. **Build to the spec**, on the leading platforms first and then the followers, in the same change.
4. **Ship the spec with the code.** The commit that changes the UX carries the spec change and the stories or tests it cites; its Conformance table says which platforms match.

## Reviewing

A review of a change that touches UX reads the spec diff before the code diff, then checks the code does what the lines say. It flags:

- A UX change with no spec diff, or a spec diff that doesn't match the code.
- A touched feature or component with no spec (backfill missing).
- A tagged line whose proof doesn't actually check it, or a `no coverage` that a gallery story or test could easily cover.
- A follower platform behaving differently from the spec without a platform note, or a Conformance row that the change made wrong.
- A section marked `confirmed by` that the change altered without new sign-off.

## Backfilling

Most of the app predates these specs. Close that gap continuously:

- Touching a feature or component without a spec → write one for it in the same change, describing what the leading platforms do today, all `observed`.
- Touching one with a spec → check it still matches, and fix the spec or the code where it doesn't.
- Drift found anywhere goes into the Conformance table immediately, even before it's fixed.
- A follower platform implementing a feature starts from its spec, not from reading the Mac's or iPhone's code; no spec yet → write it first (backfill), then build.

## Index

- [Keyboard shortcuts](shortcuts.md) — every command's key on every platform, generated from the Mac's catalog and checked for collisions

### Composites

- [Sidebar](composites/sidebar.md) — the desktop's left panel: navigation, Needs you, projects and their sessions, scratch pads
- [Session triage](composites/session-triage.md) — how a list of sessions splits into needs you, active and folded
- [Scratch pads](composites/scratch-pads.md) — one-off sessions outside any project, and how they leave Needs you once opened
- [Reference cards](composites/reference-cards.md) — live cards under an agent's message for the agents, sessions, proposals, pull requests, issues and runs it links
- [Transcript time](composites/transcript-time.md) — day dividers and when each message was sent, in every transcript
- [Pull request detail](composites/pull-request-detail.md) — one pull request: merge box, description, timeline, sidebar and its actions
- [GitHub Actions](composites/github-actions.md) — a project's workflow runs, their jobs, logs and artifacts, and rerunning, cancelling or starting one
- [Teammates list](composites/teammates-list.md) — the team page: a card per teammate with what it's doing, last said and runs next, then background automations
- [Automation detail](composites/automation-detail.md) — one automation's Overview (what it does, whether it's working, its runs) and its five settings pages
- [Following in signal triggers](composites/signal-following.md) — threads, channels, PRs and Linear issues or projects a signal trigger follows, kept up to date by its teammate
- [Shared drafts](composites/shared-drafts.md) — an agent's unsent message kept on the host, so it follows you between devices
- [Argus Assistant](composites/assistant.md) — the one chat that changes settings, manages automations, teammates and blueprints, answers from the docs and opens screens, every change with Undo
- [Agent project settings](composites/agent-project-settings.md) — a project agent reads and changes its own project's settings, each change in its chat with Undo
- [Back and forward](composites/history-navigation.md) — the main window's screen history, stepped through from the chevrons, the Go menu, the keyboard and the mouse
- [Custom widgets](composites/custom-widgets.md) — Home Screen widgets an agent builds from a sentence or a template (PRs, CI, releases), refreshed by the host, with a one-time intro on the phones
- [Chat export](composites/chat-export.md) — one chat saved as Markdown or JSON from its tab menu, the palette or history, or shared from a phone
- [Teammate mentions](composites/teammate-mentions.md) — `@handle` in a chat: the agent asks that teammate, or the front desk hands the message over

### Components

- [Session row](components/session-row.md) — one session in any list
- [Agent message](components/agent-message.md) — a message another agent or Argus sent into a chat, including the callback note an orchestrator gets when its children stop
- [Simple transcript](components/simple-transcript.md) — the chat for people who don't read code: every message, each turn's work as one line
- [Transcript image](components/transcript-image.md) — an image in a chat: fetched by reference as it scrolls into view, cached, with loading, failed and Retry states
- [Composer attachments](components/composer-attachments.md) — the chips above the composer: images, videos and any other file, sent to the agent as images or paths
- [Conductor version](components/conductor-version.md) — which conductor agents and terminals use, bundled or pinned, through `~/.argus/conductor/current`
- [Secret request](components/secret-request.md) — the card for an agent's `request_secret`: a masked field that never reaches the chat, and feedback that does
- [Proposal action](components/proposal-action.md) — a proposal card's primary button: start, open, clean up or copy a command
- [Plan approval](components/plan-approval.md) — the card for approving or refining an agent's plan, in the transcript
- [Image editor](components/image-editor.md) — rotating, cropping, redacting and marking up an attached image before it goes to the agent
- [Video frame annotation](components/video-frame-annotation.md) — grabbing a frame of a linked video, marking it up and sending it with its time
- [Tool call card](components/tool-call-card.md) — one tool call in the transcript, collapsed to a line until opened
- [MCP app](components/mcp-app.md) — the app an MCP tool ships, under its call
- [Message actions](components/message-actions.md) — reply, copy, edit and fork from a message: right-click on the desktop, long press on a phone
- [Actions run card](components/actions-run-card.md) — a GitHub Actions run, or a pull request's checks, live under the message or tool call that links or watches it
- [Stalled chat card](components/stalled-chat-card.md) — the card above a chat stalled on a usage limit or a signed-out account: continue on another account or runner, or sign in again
- [Stopped agent notice](components/stopped-agent-notice.md) — the card above a stopped agent's composer: why it stopped, and Resume or Start New Agent
- [Composer code formatting](components/composer-code-formatting.md) — backtick code in the message box drawn monospaced as you type
- [Markdown blocks](components/markdown-blocks.md) — how agent markdown splits into lists, nested items, tables and other blocks in the native apps
- [Chat file links](components/chat-file-links.md) — file paths in a chat that open the file, including an agent's scratchpad on the phones
- [Run report](components/run-report.md) — what an automation run reported: its blocks or markdown, selectable for copying
- [Mention picker](components/mention-picker.md) — the composer's `@` menu: files and folders to mention, searched or browsed
