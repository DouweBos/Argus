# @argus/peacock

## 0.46.0

### Minor Changes

- 4010028: In the web app, long chats with many screenshots open quickly: each image loads when you scroll to it, shows its frame while it loads, is kept in the browser for next time, and offers Retry if it couldn't load. <!-- platforms: mac, windows, linux -->
- df3290d: Every file you drop, paste or attach in the message box becomes a chip instead of text, and videos show their first frame and length; click one to play it. The web app can now attach any file, not just images. <!-- platforms: mac, ios, android, windows, linux -->
- 838d056: A secret request can be answered with feedback instead, so you can tell the agent what it got wrong and let it ask again. <!-- platforms: mac, ios, android, windows, linux -->
- abe08c6: In the web app, typing `@` in a chat lists your teammates above files, a teammate you mention shows as a pill that opens its page, and an agent asking a teammate shows "Asked @handle" with a link to that conversation. The front desk's "Sent to @handle" line opens the teammate's conversation at your message, and a deleted teammate's handle stays plain text. <!-- platforms: mac, windows, linux -->

### Patch Changes

- a8572bb: The Assistant's change card has a widget kind. <!-- platforms: mac, ios, android, windows, linux -->

## 0.45.0

### Minor Changes

- 6822f39: A pull request's Checks cell unfolds its checks in place, grouped as GitHub groups them, and picking a GitHub Actions check opens its run inside the pull request on that job. <!-- platforms: mac, ios, android, windows, linux -->

## 0.44.1

### Patch Changes

- 22b47e7: Pull request states use GitHub's colours everywhere: open is green, draft grey, merged purple and closed red. <!-- platforms: mac, ios, android, windows, linux -->

## 0.44.0

### Minor Changes

- 71dad54: Following something new offers Catch up: one run that looks back at what was already said there, from the follow's line in a conversation or the Following menu. <!-- platforms: mac, ios, android, windows, linux -->

## 0.43.0

### Minor Changes

- 40fed7b: In the web client, a signal automation lists what it follows, with Add for a pasted link and Extend or Stop following on each item, picks Following's events by source, and can run once a day at a set time. A teammate's changes to itself show as one line with Undo. <!-- platforms: mac, windows, linux -->
- e9340b8: An automation can now hand you a command to run yourself, such as deleting a simulator or pruning a package store: its proposal shows the command and a button that copies it. <!-- platforms: mac, ios, android, windows, linux -->
- 3708a20: The day label pinned to the top of a chat now shows only while you scroll and fades out two seconds after you stop. <!-- platforms: mac, ios, android, windows, linux -->
- 52cd1f8: The Teammates page shows each teammate as a card with what it is doing, what it last said and when its next duty runs, under a strip of who is working, new reports and the next duty, followed by your background automations. <!-- platforms: mac, ios, android, windows, linux -->
- 2be6966: In the web app, a GitHub Actions run an agent links or watches shows as a live card with its jobs and progress, and a pull request card lists its pending or failing checks. <!-- platforms: mac, windows, linux -->

### Patch Changes

- a3586e2: In the web app, an Actions run card's expanded jobs fold again with Show fewer. <!-- platforms: mac, windows, linux -->

## 0.42.0

### Minor Changes

- efe2db8: In the browser, a GitHub or GitLab issue in a pull request shows as a pill with its open or closed state and opens on the code host; GitLab's `!123` shows as a merge request pill. <!-- platforms: mac, windows, linux -->
- 198335e: In the browser, edit a pull request's description with Write and Preview, saved after a confirmation naming GitHub or GitLab. <!-- platforms: mac, windows, linux -->
- 198335e: In the browser, a pull request's guide takes comments on its lines, answers questions about each stop and posts your review; Branch offers Check out in a session, `#123` pills show their state, and the merge box stacks on narrow screens. <!-- platforms: mac, windows, linux -->
- 752800c: In the web client, a pull request now opens on an Overview: a merge box that says whether it can merge and what to do next, the full description with reactions, comments with an All, Unresolved and Mine filter, commits on the timeline, a New marker since your last look, and reviewers, linked issues and the stack beside it. Its review guide, commits, checks and files each have a tab. <!-- platforms: mac, windows, linux -->
- 6a8cb85: In the web client, click an attached image to edit it before sending: rotate and crop it, black out what the agent shouldn't see, and mark it up with numbered pins, boxes and arrows with notes, or draw freehand. <!-- platforms: mac, windows, linux -->

### Patch Changes

- fd76228: Message actions — reply, copy, edit and fork — are in the message's right-click menu instead of a bar that appears on hover. <!-- platforms: mac, windows, linux -->

## 0.41.0

### Minor Changes

- daba40d: When an agent calls an MCP tool that ships its own app, such as a diagram or a chart, the app now shows under the tool call in the chat. Turn it off in Settings. <!-- platforms: mac, ios, android, windows, linux -->

## 0.40.0

### Minor Changes

- 569f223: `AppSidebarFolder` can be dragged by its header, dims while dragged, and shows an insertion line above or below it while a folder is dragged over it. <!-- platforms: mac, ios, android, windows, linux -->
- ba99070: `AppSidebarFolder` nests: a folder passed as another's child renders inside it, one indent step further, and its count covers its subfolders. <!-- platforms: mac, ios, android, windows, linux -->

## 0.39.0

### Minor Changes

- 5d946d5: New `MessageQuote` and `ChangeDivider` components, a `quote` slot on `MessageBubble`, an `onReply` action on `MessageActions`, a `muted` mark on sidebar rows, and `BellOffIcon`, `ReplyIcon` and `SwapIcon`. <!-- platforms: mac, ios, android, windows, linux -->

## 0.38.0

### Minor Changes

- 2ac15d1: `AppSidebarGroup` can show an insertion line above or below it while something is dragged over it. <!-- platforms: mac, ios, android, windows, linux -->

## 0.37.0

### Minor Changes

- 0c6ae9c: Adds `EntityPill`, an inline link to something in Argus drawn as a pill with an icon for its kind. <!-- platforms: mac, ios, android, windows, linux -->

## 0.36.0

### Minor Changes

- 14e9ddf: Group projects in the sidebar with folders: create, rename and delete them, and move projects in and out by dragging or with Move to Folder. Every device attached to the computer sees the same folders. <!-- platforms: mac, ios, android, windows, linux -->

## 0.35.0

### Minor Changes

- 3ec1afb: Your account now shows which app each computer and device is, like "Argus on Douwe's iPhone" or "Proteus runner on Douwe's MacBook", in approval prompts and the account's device lists. <!-- platforms: mac, ios, android, windows, linux -->
- 7d168bb: When an agent hits its plan limit, the chat now shows a quiet note saying when it continues or which account it switched to, instead of looking like a reply from the agent. <!-- platforms: mac, ios, android, windows, linux -->
- fbc3fc4: Usage meters now show a labelled Pace marker on the bar, showing where your usage would be if you spread it evenly across the window. <!-- platforms: mac, ios, android -->

## 0.34.0

### Minor Changes

- c410412: A session can span several projects: when a message links another project, Argus offers to give the session a worktree of it on the same branch, set up by that project. The agent works in every repository, the git view lists each one, and each is merged or opened as a pull request on its own; deleting the session removes every worktree. <!-- platforms: mac, ios, android -->

## 0.33.0

### Minor Changes

- 4750928: The message field has a ⋮ menu, and choosing the Claude account a chat runs on now lives in its Account submenu. <!-- platforms: mac, ios, android -->
- b95d5fd: Agents you haven't used for an hour pause to free memory and show a snooze icon; your next message picks the same conversation back up. Change the timeout in Settings → Agents. <!-- platforms: mac, ios, android -->

## 0.32.0

### Minor Changes

- e6ce99f: Joining a huddle from the web looks like the rest of Argus: the app icon, a step-by-step path in, a preview of the request the host sees, and what you can do once you're let in. <!-- platforms: mac -->
- d7f8ed9: Project Settings → Branch protection has a "Protect the default branch" switch. When it's on, sessions hide Push on the default branch and Merge into it, and work lands through a pull request instead. <!-- platforms: mac, ios -->

### Patch Changes

- f49ba1d: The web app's TV remote now matches the Mac app's: a full-size clickpad under the picture with Menu, Play/Pause and Home (Back and Home on Android TV), and only one "Take control" button while someone else is driving. <!-- platforms: mac -->

## 0.31.0

### Minor Changes

- 672d1e1: Adds `SecretRequestForm`, a masked field with Send securely and Decline buttons for an agent's secret request. <!-- platforms: mac, ios -->
- 1e29b03: Slash commands sent to the agent, like `/compact`, show as a chip in the web transcript, with anything typed after them as the message text. <!-- platforms: mac -->

## 0.30.0

### Minor Changes

- e43d856: Runner pickers show a runner whose CLI isn't installed as unavailable, with how to install it, instead of letting an agent fail to start on it.

## 0.29.0

### Minor Changes

- 7772de5: Adds `PullRequestState`, GitHub's pull request icon coloured by state, the `--pr-open`, `--pr-draft`, `--pr-merged` and `--pr-closed` tokens, and a `pullRequest` slot on `SessionCard`.

## 0.28.0

### Minor Changes

- f9afd84: Adds `AccountMemberActions` (rename and remove for an account member) and per-row actions on `AccountMemberList`.
- b900bdb: Adds `WorkLogRow` for a turn folded into "Worked for…", and `CollapsedToolGroup`, `MessageActions` and `MessageEditForm` lifted out of the desktop chat.
- a12de34: Adds a design viewer and a design compare pane: a Figma frame with its layers, comments and pages, and how it differs from the device.
- cbf496c: Adds a device host list with a start action for EAS Simulator sessions, and a read-only list of connected integrations.
- 8aead07: Adds a read-only code viewer with syntax highlighting, a file search panel, a search-and-pick palette and an xterm terminal view, plus syntax and terminal colour tokens for both themes.
- c07cb00: Adds the inbox and automation screens — inbox, proposal detail, automations list, automation detail and editor, memories, runs, quick run and describe — plus the `MenuChip` and `ToggleList` pickers they use.
- 42b417f: Adds the Issues screen's pieces: `IssueBoardView`, `IssueListView`, `IssueFilterBar`, `IssueSearchField`, and the issue page (`IssueDetailPage`, `IssueBody`, `IssueActivitySection`, `IssueProperties`, `CommentComposer`, `IssueMediaEmbed`).
- 06a0a7b: New app shell building blocks modelled on Argus for Mac: an inset sidebar with search, nav rows, project headers and session rows, a flat toolbar with breadcrumbs, agent tabs, the session context card, a tabbed side panel, project badges and flat icon buttons, plus a flat chrome theme with the Mac's neutral surfaces.
- 86b5d1c: Adds `McpServerList`, an agent's MCP servers and whether each one connected.
- 6b31231: Adds components for shipping work: a commit form with summary, description and commit options, a land-work card, branch rows and comparison, commit rows, the pull request list, the pull request detail pieces with a merge split button, and an open pull request dialog.
- 86b5d1c: Adds `StartComposer` with `StartWorkspaceChip`, `BranchChip` and `PickerChip`, plus `ChatHistoryList` and `ForkChatDialog`, lifted out of the desktop app so the web client draws the same start, history and fork screens.
- 53bc66e: Warnings that repeat now fold into one entry with a count, removing a Claude account asks first, and the theme setting shows a preview of each colour scheme.

### Patch Changes

- a3951d2: When someone else is driving a device, the screen stays fully visible with a small notice to take control, so huddle guests can watch a demo instead of a blurred picture.
- 1473ad0: Argus now describes itself as an agentic IDE for front-end development rather than mobile only.
- 921b956: Section headings in the inbox no longer lose their first letter.

## 0.27.0

### Minor Changes

- e2df032: Agents and commands Claude starts in the background now show that they are still running, with a live timer, and how long they took once they finish. The turn summary on the Mac also says how many are still running.

## 0.26.0

### Minor Changes

- a7fd4d3: Sign in at houwert.dev/argus/app to use Argus from any browser: approve it once from your iPhone or Mac, then open any computer on your account through its tunnel.
- a7fd4d3: Add the projects you've used the Claude Code CLI in all at once with Import from Claude Code, next to Add repository. Busy, recently used ones are picked for you, and their chats come along into history.
- a7fd4d3: Pick a colour theme — Amber, Grove, Ocean, Ember, Iris or Rose — in Settings → Appearance. Each tints the accent and backgrounds in both light and dark, on the desktop, the Mac app and the phone.
- a7fd4d3: The issue board uses Linear's own status and label colors, opens on every status that has open issues, and lists all of your teams' statuses under hidden columns.
- a7fd4d3: Change an issue's status or priority from a menu you can search and pick from by number (`S` / `P` open it). Hovering shows how long the issue spent in each status.
- a7fd4d3: Add Muted, a black-and-white colour theme that is now the default. Anyone who already picked a colour theme keeps it.
- a7fd4d3: Add `ZoomPanImage` and `DesignLayerList`, and a heatmap mode for `ImageDiff`.
- a7fd4d3: Add `FigmaIcon`, and `beforeLabel` / `afterLabel` on `ImageDiff` for comparisons that aren't before and after.
- a7fd4d3: Add `FilterMenu` and `FilterChip` for Linear-style filter bars.
- a7fd4d3: Add `InlineVideo`, and a `renderEmbed` hook on `Markdown` to swap links and images for richer embeds.
- a7fd4d3: Add `IssueActivity` (an activity timeline with folded event runs and comment threads) and `LabelChip`.
- a7fd4d3: Add `IssueBoard`, `IssueCard`, `IssueStatusIcon` and `PriorityIcon` for tracker boards.
- a7fd4d3: Add `IssuePicker`, a searchable multi-select list of tracker issues anchored to a trigger.
- a7fd4d3: `Markdown` takes an `onLinkClick` to handle links in the app, and a `Chip`'s remove button no longer also clicks the chip.
- a7fd4d3: The Usage screen gains Cost and Tokens tabs that chart your Claude Code usage over the past day, week, month or quarter, with an estimated API cost, a split by token type and a per-model breakdown.
- a7fd4d3: A new Usage screen shows how much of each Claude plan limit is left — the 5-hour session, weekly caps and monthly spend — with reset countdowns and whether you are ahead of pace.

### Patch Changes

- a7fd4d3: Sessions with no line changes no longer show a "+0 −0" diff stat.
- a7fd4d3: Switches use amber when they're on in the Muted colour theme.

## 0.25.1

### Patch Changes

- 39f8459: Message timestamps in the agent chat no longer cover the start of a message or a tool call's title when you hover it.

## 0.25.0

### Minor Changes

- 40a5499: An agent waiting for a usage limit to reset now shows when it will continue automatically.
- 1da7160: The usage-limit banner has a Cancel button that stops an agent from being continued automatically until one of its turns gets through.

## 0.24.0

### Minor Changes

- 85f3580: Proposal cards on the desktop and phone now show each step of a start — creating the worktree, running setup, starting the agent — and say why a start failed, with a button to try again.

## 0.23.0

### Minor Changes

- 3b042ae: Sessions stored on an external drive show a small drive icon in the sidebar and in the iOS app.

## 0.22.0

### Minor Changes

- a2215da: Scratch pads let you start an agent that belongs to no project, in its own folder, from the sidebar, the command palette or the iOS app.

## 0.21.0

### Minor Changes

- 719f4be: Proposals in the inbox have a View run button that opens the automation run that raised them, so you can read its report or leave feedback without hunting for it — on desktop and on your phone.

## 0.20.0

### Minor Changes

- a1a9a9d: The account switcher now shows which account you are actually signed in as, and
  tells a spent weekly limit apart from an expired sign-in. The limit badge clears
  on its own once a run succeeds.

## 0.19.0

### Minor Changes

- bc535cd: System messages take a `tone` of `error` or `warning`, replacing the `isError` flag.

## 0.18.1

### Patch Changes

- 4d2a9a2: Proposal cards on the home screen now read left-aligned instead of centred.

## 0.18.0

### Minor Changes

- f5369e0: Proposals you already handled yourself can be marked as done instead of dismissed, so agreeing with one no longer reads as rejecting it.

## 0.17.0

### Minor Changes

- 4338b81: A huddle on a wide screen now shows the conversation and the shared device side by side in a resizable split, and the device gets a claim bar that says who's driving with buttons to take control or hand it back.
- 1111d9a: New DeviceStage component: a live device picture presented at the device's real orientation, with pointer input mapped back into the device's own coordinates. The Apple TV Siri Remote moved here too, so every surface driving a TV shares one.
- a4613c1: New ToolInputFields component: a tool call's input as labelled values, with nested objects and arrays flattened into readable paths.

### Patch Changes

- 7e0d47d: Huddle guests can rename themselves from a new settings button, the huddle now fills a landscape tablet instead of a narrow column, and chat avatars stay round next to multi-line messages.

## 0.16.0

### Minor Changes

- 6518f06: New `DeviceDriverBadge` showing who is driving a shared device and who is being refused it, and `GuestList` rows can now say someone is waiting for the device.
- 6518f06: New `HuddleChat` for a room's side conversation, a `ChatIcon`, and a `useUnreadCount` hook for "3 since you last looked" badges.
- 6518f06: New `InviteMessage` for showing a ready-to-paste invitation with copy actions for the message and the bare link.
- 6518f06: New `TypingIndicator` for showing who is composing a message, with the dots bouncing where its ellipsis would be. `GuestList` rows can now say someone is typing, and `ThinkingDots` takes a `slow` variant for dots that sit in running text.
- 6518f06: The remote web client now uses the full screen on an iPad or a desktop browser: your projects and sessions stay in a resizable sidebar beside whatever agent, device or diff you have open. Phones keep the single-column layout.

  Touch handling got a pass too — pinch-zoom works again, the composer stays above the keyboard, the layout clears the notch in landscape, and hover styles no longer stick after a tap. With a hardware keyboard, Cmd+[ and Cmd+] move back and forward, Cmd+\ toggles the sidebar, Cmd+K jumps to the composer and Cmd+/ lists the lot.

  The remote client's model, mode and project pickers, its slash-command list and its @-mention picker now look and behave exactly like the desktop's, and its session cards pick up the desktop styling.

## 0.15.0

### Minor Changes

- 844011e: Automations show their trail in the window title bar — Argus · Automations · the automation · the run — instead of a back link inside the page, and every step is clickable. The session an automation run spawns its agent into now sits under that run too, rather than looking like one of your own worktrees.

## 0.14.0

### Minor Changes

- b1600ee: New `SetupBlocker` component for explaining a blocked action: what went wrong, why, the steps to fix it, and a copyable command.

## 0.13.0

### Minor Changes

- 1de4556: GuestList can remove a guest who has already been decided on.
- 1de4556: MessageBubble can attribute a user message to a named sender.
- 1de4556: New DirectoryBrowser component for picking a folder from a caller-supplied listing, plus Laptop and Host icons.
- 1de4556: QueuedMessage can attribute a queued message to a named sender.
- 1de4556: New QueuedMessageEditor for editing a queued message in place.
- 226eb2b: Remove organizations and cross-repo tasks. Argus is now built around projects and sessions only — the Organizations screen, sidebar section, and task orchestration are gone, along with the agent prompts and MCP tools that went with them.
- 1de4556: Automation reports can now come back as a dashboard: headings, stat strips, tables, lists, bar and line charts, plus live cards for the sessions and proposals they mention. Reports written as plain markdown keep rendering exactly as before.
- 1de4556: Run history rows can show which automation a run belongs to.
- 1de4556: First launch is now just a welcome screen and a telemetry choice. Missing setup — the Claude CLI, a signed-in Claude account, git, your git identity, notification permission — shows up as a card on the home screen with a one-click fix instead of a wizard step, and your git identity is now editable in Settings → Git.

### Patch Changes

- 1de4556: Fix the Claude account switcher showing "Sign in again" on every account, and stop agents from running against a removed account — which made them fail with authentication errors.

## 0.12.3

### Patch Changes

- 5d18ded: Image attachments in chat messages now have a subtle outline so they stand out from the background.
- 43edb2d: The loading spinner on a running sub-agent tool call now spins in place instead of swinging around an off-centre point.

## 0.12.2

### Patch Changes

- e0c539b: Fix the sub-agent loading indicator wobbling instead of spinning.

## 0.12.1

### Patch Changes

- e1be735: Give each Claude account its own CLI identity so agents stop failing with "OAuth session expired and could not be refreshed" after switching accounts. Accounts whose credentials stop working now show as Signed out in Settings with a Sign in again button.

## 0.12.0

### Minor Changes

- 708322f: Device UI inspection is now Apple-only and reads the running app in-process for
  much richer detail — real class names, resolved colors and fonts, text, and the
  full view/layer tree — instead of the accessibility-only snapshot. The Inspect
  mode only appears for iOS/iPadOS/tvOS runtimes. If the app isn't set up for
  inspection, Inspect now offers one click to restart the running app with it
  enabled, or — on the home screen — a picker to launch any installed app with
  inspection. Selecting an element lets you live-edit its text, colors, alpha,
  visibility, corner radius, and border right on the device. Adds a ColorSwatch
  component to the design system.

### Patch Changes

- f1126d7: Anchored dropdowns (run commands, runtime picker, runtime links) no longer close when unrelated parts of the app scroll, such as the agent chat auto-scrolling on a new message.

## 0.11.0

### Minor Changes

- fcee84e: Sub-agent tool calls now show a spinner next to their title while the sub-agent is still running, so you no longer have to watch the "+N more" count to tell if it's finished.

## 0.10.0

### Minor Changes

- eaeea3f: Session cards now share one design-system component across the desktop sidebar and the remote web client, so both render the same icon, badges, and diff stats. The remote web session list picks up the desktop's colors and styling instead of its previous grey, hand-rolled look.
- 7d3f24d: Connected capture cards and cameras now show up as devices you can watch live. Pick one from the runtime target picker's new Video Inputs section, or open it from the Devices list, to see its picture. It's view-only.
- eaeea3f: The remote web client now mirrors the desktop chat faithfully: markdown, per-tool rich rendering, edit/write diffs, embedded images the agent read, nested sub-agent activity, and task/todo lists — all read-only. The chat presentation layer is now shared design-system components, so the desktop and web views stay in sync.
- eaeea3f: Permission prompts in the remote web client now render inline in the transcript, exactly like the desktop — including the interactive AskUserQuestion form and plan approval — instead of a separate raw prompt card at the top. You can pick answers, send plan feedback, or allow/deny right where the tool call appears.
  </content>
- eaeea3f: You can now queue messages to a busy agent from the remote-control web client — type while it's working and the message is held, then sent automatically once the agent goes idle. Queued messages show in the transcript and can be removed before they send.

## 0.9.1

### Patch Changes

- 2ce69f8: Fix the Force Push checkbox in the Push dialog unchecking itself, and clarify its wording so it matches what force-pushing actually does.

## 0.9.0

### Minor Changes

- a5d5448: Add `HoverTimestamp` — a wrapper that overlays a hover-revealed time gutter on its children, supporting both single timestamps and time ranges.

## 0.8.0

### Minor Changes

- e0de455: Chat now shows a single "Unread" divider above the first unread message instead of marking each message individually. The divider clears as soon as you scroll past it, and the hover "Mark as unread" action moves it back to that point. Agent tabs, session cards, and project cards still show an accent dot when any of their agents have unread messages.

### Patch Changes

- 304c032: Fix AskUserQuestion answers that contained commas or free-form text being shown as "No answer" after submission. Selected option labels are now matched by substring scan rather than comma splitting, and any free-form note is rendered alongside the picks.

## 0.7.1

### Patch Changes

- 9e403af: Polish git status badges: ahead-of-base badge in the sidebar matches the height of branch badges, and ref badges no longer show a stray accent glow on the active branch.
- ed2f3c3: Project folder badges on the home screen now keep their accent color when agents are running, instead of turning green.

## 0.7.0

### Minor Changes

- 5d835fa: Adds a full-featured git workspace: a sidebar for branches, tags, remotes, and stashes; a commit history graph with author avatars, refs, and inline commit details; a working copy view with multi-select staging and quick actions; drag-and-drop to reorder, squash, revert, and apply commits; an integrated commit composer with autocomplete and amend support; tools for blame, compare, image diffs, interactive rebase, auto-fetch, and pull request authoring; and a keyboard shortcut cheatsheet.
- 4cc2959: Added a Link button to the runtime toolbar for connected simulators and emulators. It opens a dropdown of project-configured deep links (set under `simulator_deeplinks` in `.argus.json`) and fires the chosen one into the device. Deep links can be grouped into folders, and folders may nest. The Project Settings dialog now ships a polished tree editor for the list, plus editable Deep links and Related projects sections, and the rest of the dialog has been brought up to the same polish: list items render as cards with hover-revealed delete buttons, empty states use a real illustration, Platforms toggles are interactive chips, Run command "Requires running" entries are togglable chips, Branch protection's Advanced block uses a proper collapsible, and the JSON preview shows in a code block with a built-in copy button.

## 0.6.0

### Minor Changes

- 988c5db: Add anonymous usage and crash reporting via PostHog. Argus only sees which features are used and what errors occur — never your prompts, file contents, project names, or any identifying information. New installs now choose during onboarding whether to share data; the default is off until you opt in. A "?" button at the bottom of the tool rail (always visible) opens an anonymous feedback dialog. Flip the choice any time under Settings → Privacy. Disabled in development builds.

### Patch Changes

- 87b2808: Soften the dark theme: backgrounds are lifted from near-black to a slightly lighter slate, and primary text is dimmed from pure white to an easier-on-the-eyes off-white.
- 98e243c: The branch icon in session cards stays the same size when the session name is long.

## 0.5.0

### Minor Changes

- 90fec94: The session home now shows a live initialization status widget while a new worktree is being set up — current step, total remaining, and the file or command in flight — alongside the existing "Setup" terminal output. Adds a reusable `ProgressBar` primitive to Peacock.

### Patch Changes

- 713a8cf: Modal dialogs now overlay the entire app instead of being clipped to wherever they were triggered from, so the single-runtime confirmation no longer appears stuck inside the top bar.

## 0.4.1

### Patch Changes

- ef5d5f5: Improve contrast of chat message hover action buttons in light theme so the icons are no longer grey-on-grey.

## 0.4.0

### Minor Changes

- 64ad9f3: A new Debug panel in the toolrail lets you watch live conductor output for any device. It ships with two tools — streaming app logs and a periodic memory sampler — and is scaffolded so more device diagnostics can slot in as conductor adds them.
- 70f9047: App settings and project settings now open in a shared iPad-style screen with a list of sections on the left and the active section's controls on the right. Project settings can now also configure protected branches and the preferred pull-request template.

### Patch Changes

- 1bfc1c3: Chat input now expands to fill its wrapper when it has no action pills, so long prompts no longer get cut off behind the send button.
- 18184d4: Running tasks in the sidebar now show an empty checkbox — the checkmark only appears once a task is completed, so a checked box reliably means "done".

## 0.3.0

### Minor Changes

- f59bc95: Show a small circular meter next to the model chip in the chat toolbar that fills as the agent's context window fills up. Hover the chip to see the exact percentage and token budget.
- 903e8c1: Attach images to the first prompt when creating a new session. Paste screenshots directly into the prompt field, or use the Attach image button — they're sent to the agent with the initial message.
- 8b4cbdf: Project cards on the home screen now have a "New session" button so you can start a session for that project without opening it first.
- 41b250b: Add `--surface-3-solid` and `--surface-4-solid` tokens — opaque equivalents of the translucent `--surface-*` overlays, for cases where an absolutely-positioned overlay needs to fully cover what's underneath.

### Patch Changes

- 1177f75: `ChevronUpIcon` now matches `ChevronDownIcon` in optical weight and default size, so up/down chevron pairs render consistently.
- 70a417e: Add a "Save entire file to disk" hover action to Write, Edit, and MultiEdit tool calls in the chat, so you can apply what an agent proposed without rerunning the tool.
- a2a4801: Truncate long agent names in the active agents list so a single row no longer expands to fill the panel.

## 0.2.0

### Minor Changes

- 58581e6: Tighten visual consistency across the home, activity, notifications, and organizations screens — rounded corners, section panels, and callout cards now share one look.
- 5275f0c: List-style screens (Organizations, Pull requests, PR detail) now share a single `GridScreen` layout that switches from one column to two on wider displays, so every grid-of-cards view responds to window width consistently.
- 58a7b1d: Organization cards on the Home screen can now be expanded to show the org's running tasks inline, and task status follows the host agent's live state — a task whose agent has gone idle no longer shows as running.
- 8a5f16b: Refresh a few icons across the app: the merge/PR icon now matches the familiar pull-request glyph, the reload icon is a cleaner single curved arrow, and the disconnect icon reads more clearly as an unplug.
- 80d103a: Session home now folds the merge status, description, and pending changesets into a single card. When a project uses @changesets/cli, the card previews every `.changeset/*.md` introduced on the session branch with its package bumps and release notes before you merge. The card now also swaps the Merge button for "Push & open PR" when the base branch is protected, lets you send a one-click "validate these changesets" prompt to an agent (useful because earlier turns often leave stale release notes behind for work that never landed), caps the changeset list so a long queue scrolls inside the card instead of pushing the merge buttons off screen, respects the project's GitHub pull-request template (auto-detecting single templates and letting repos with multiple templates pin one via `.argus.json`'s `pull_request_template` field), no longer claims a merge succeeded when it actually failed, and catches conflicts with the base branch even when they only exist in the session's staged (but not yet committed) changes.
