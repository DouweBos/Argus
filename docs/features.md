# Features

A catalogue of what Argus supports today. Each section names the surface
area, what's included, and which configuration controls it.

---

## iOS simulators

- Boot any installed iOS Simulator runtime per-session.
- Mirrored live in the Runtime.
- Agents (and you) can tap, swipe, scroll, type, press hardware
  buttons, rotate, and trigger system gestures.
- Per-session isolation — parallel sessions never interfere.
- Type in any language: accented letters, emoji, CJK and text from an input
  method all reach the device, from the Mac, the phones and the web. ⌘V in
  the device view pastes the Mac's clipboard into it.
- The simulator's hardware keyboard follows the Mac's keyboard layout, like
  Simulator.app's "Use the Same Keyboard Language as macOS" (Settings →
  Tools → **Match the Mac's keyboard layout**).
- **Select element** on the device's toolbar: Argus reads the screen once,
  hovering outlines the element under the pointer, and a click attaches it to
  the chat with its class, view path, identifiers, frame and a cropped
  screenshot. Esc cancels. Apps launched with inspection give the full native
  view tree; any other app gives the accessibility tree.
- **Device tools** from the toolbar's Tools button: switch light and dark
  mode, text size and Increase Contrast, mock a location (presets or any
  latitude and longitude), grant, revoke or reset the foreground app's
  permissions, terminate or relaunch it, send it a test push (plain text or a
  JSON payload) and open any URL. Its Hardware section presses Lock and the
  volume buttons and takes a screenshot to share or copy. Its Accessibility
  section turns on VoiceOver, Bold Text, Reduce Motion, Reduce Transparency,
  Button Shapes, Smart Invert and the colour filters (Grayscale, Red/Green,
  Green/Red, Blue/Yellow) through a small helper running inside the
  simulator. The iPhone and Android apps have the same panel under the
  device's Tools button, and the web client docks it beside the device's
  screen.

Argus detects iOS projects (Xcode, Expo, React Native, Flutter) on its own.

---

## Android emulators

- Boot any installed AVD per-session.
- Mirrored live in the Runtime.
- Tap, swipe, type, hardware keys. Text in any language goes in, pasted
  from the device's clipboard when its keyboard can't type it.
- Per-session isolation, like iOS.
- **Select element**, as on iOS, from the emulator's accessibility tree.
- **Wireless debugging**: pair a physical phone over Wi-Fi from the Devices
  screen (**Pair Android Phone**), on the Mac or from the phone apps. Pick it
  from the phones Argus finds on the network, or type the address and the
  6-digit code from Developer options → Wireless debugging → Pair device with
  pairing code. It then streams and takes input like a phone on a cable, and
  **Disconnect** drops it.
- Rotate from the toolbar, on emulators and USB or wireless devices.
- **Device tools**, as on iOS: dark mode, font size, Reduce Motion (every
  animation scale off), Wi-Fi and mobile data, the foreground app's
  permissions, force stop and relaunch, open any URL, mock location on
  emulators, the power and volume buttons, and a screenshot (the Android app
  saves it to Photos). Accessibility adds TalkBack (when it is installed) and
  Bold Text (Android 12 and later), and Debugging adds Show Layout Bounds. Argus for Windows and Linux has the same
  panel; it leaves Tools out for iOS simulators it can only see through a Mac
  device host.

Argus detects Android projects (Gradle, Expo, React Native, Flutter) on its own.

---

## Device hosts — devices on another machine

Add a machine you can reach over SSH under **Settings → Tools → Device
hosts** on the Mac (**Settings → Device Hosts** on Windows and Linux), and its devices show up next to your own in every device picker,
the Devices screen and the iPhone and Android apps, labelled "on <host>".

- **iOS simulators** on another Apple silicon Mac with Xcode.
- **Android emulators and phones** on another Mac or a Linux machine with
  the Android SDK — its AVDs and whatever is plugged into it or paired over
  Wi-Fi. Boot an AVD from Argus (it runs without a window there), shut it
  down, stream it, tap, swipe, type and press its buttons, rotate it and use
  Device tools, from the Mac and the phones.
- **Agents drive them too.** Hand a child agent a device host's emulator in
  `spawn_agent` `devices`, and `conductor` (taps, UI trees, screenshots, app
  installs) works on it as on a local one. So do the device log and deep
  links.
- Everything rides the one SSH connection per host: the video, input and
  `adb`. Nothing listens on the network.

See [App settings → Device hosts](./app-settings.md#device-hosts) for setup.

---

## Embedded Chromium browser

- Chromium running inside Argus.
- Per-session: the browser navigates to the session's allocated URL.
- Agents can click, type, scroll, fill forms, and run JavaScript.
- DevTools available on demand, per-session.
- **Select element**: hover the page, click an element, and it lands in the
  chat as a chip — its selector, component, text, styles, bounds and a
  cropped screenshot — so you can type "make this red". Each chip takes its own
  note for the agent, and chips stay with the chat's draft until it's sent.
  The file and line it's written in come from React, Vue or Svelte's dev
  hints, a dev plugin's source attribute, or React 19's JSX stack mapped
  through the dev server's source maps. Simulators and emulators have the same
  button on their toolbar, and the device inspector's **Attach to Chat** does
  it for a view selected there.

Point it at your dev server with `browser_url` in Project Settings (e.g.
`"http://localhost:{PORT}"`).

---

## macOS apps

Off by default; turn on **macOS apps** in Settings → Tools.

- The Device tab's picker gets a **macOS Apps** section: every window open on
  this Mac, with its app's icon and title. Argus itself is never listed.
- The picked window is mirrored live in the Runtime. Clicks, scrolling and
  typing in the mirror go straight to that window, without moving your
  pointer or bringing the app to the front.
- macOS asks for two permissions, and the Device tab explains both with a
  button for each: **Screen Recording** to show the window (required) and
  **Accessibility** to click and type into it (without it the mirror only
  watches). Argus checks again whenever you switch back to it.
- Agents drive the same apps with `conductor --device macos`
  (`launch-app <bundle-id>`, `window focus`, `menu`, taps and typing), and are
  told so while the tool is on.
- Only for sessions on this Mac. The picture never leaves the app: it isn't
  recorded, and it doesn't stream to the iPhone or Android apps or to another
  computer, since that would put your whole desktop on the network.

---

## Terminals

- Real terminals, per-session, started in the session's worktree.
- Configurable in Project Settings under `terminals[]` — declare a name,
  starting directory, and any auto-launch commands.
- Both the agent and you can drive the same terminal.
- Reopen a terminal — or open it in another window — and it shows what
  it printed so far before carrying on live.
- Paired phones can follow a session's terminals and dev servers,
  read-only.

---

## Run commands

- Long-running processes declared in Project Settings under `run[]` —
  typically your dev server, watcher, or build.
- Each run command has a title, a shell command, and optional flags:
  - `restartOnRerun` — kill and restart on every relaunch.
  - `cwd` — run in a subdirectory of the worktree.
  - `requires` — declare dependencies on other run commands by title; any that aren't running are auto-started first.
  - `prerequisites` — block start until a check command passes.
- Output is streamed live into the Runtime with ANSI colour and
  link detection.

See [Project settings → Run commands](./project-settings.md) for
the full schema.

---

## Previews and diagrams

- **Markdown** in the Mac code view opens rendered: tables, task lists,
  highlighted code, images from the worktree and links that open the file
  they point at (or the browser). A Source / Preview / Split switch above the
  file flips between the text, the page, and both side by side, the page
  following your typing. Settings → Editor → **Markdown files open in** picks
  the default. The iPhone and Android file viewers render Markdown too, with
  a button to see the source.
- **Mermaid** diagrams (` ```mermaid ` fences) are drawn in agent
  transcripts and Markdown previews on the Mac, iPhone, Android and the web,
  in the app's colours for light and dark. Pinch or the zoom buttons to zoom,
  drag to pan, Expand to see it full size, Copy Source for the text. A
  diagram Mermaid can't parse shows its source with Mermaid's error. The
  native apps draw diagrams offline, in a sandboxed page with no network.
- **PDFs** open in the code view and the phone file viewers, with page
  navigation and zoom.
- **Images** (PNG, JPEG, GIF, WebP, SVG and more) open as images, with zoom
  and pan, instead of as a binary file.

- **HTML** pages render in a sandboxed web view: in the Mac code view
  beside their source (Source / Preview / Split, the page reloading as you
  type), and in the iPhone and Android file viewers with a button to see the
  source. Scripts, styles and images from the worktree load; nothing else
  does, so the page can't reach the network or leave anything behind. **Allow
  Network** (a checkbox above the page on the Mac, in the ⋯ menu on the
  phones) lets one preview load from the web until you close it — it is never
  remembered. Links to other worktree files open them; web links open in the
  browser.
- **Jupyter notebooks** (`.ipynb`) open as their cells: Markdown rendered,
  code highlighted in the kernel's language, and the outputs saved with each
  cell — printed text, tables, charts and other images, and errors with their
  traceback. HTML output shows as its text form (or its source), never
  rendered. On the Mac the switch above the file shows the notebook's JSON
  beside it or instead; the phones have a button to see the source.
- **Office documents** — Word, Excel, PowerPoint, Keynote, Pages and
  Numbers files — open in the system's preview in the Mac code view and the
  iPhone file viewer. Android has no system preview, so its file viewer
  offers **Open With** to show a read-only copy in an installed app.
- **Large files** open read-only, a page at a time, instead of not at all:
  past 5 MB in the Mac code view (the editor's limit) and past 2 MB in the
  iPhone and Android file viewers. A banner says why it can't be edited, and
  Previous / Next step through the file with its line numbers.

PDFs, images and Office documents up to 8 MB open in place; larger ones open in their default
app on the Mac.

**Attached documents.** A Word (`.docx`), PowerPoint (`.pptx`), Excel
(`.xlsx`) or RTF file attached to a message, from any client, reaches the
agent as its text as well as its path: paragraphs, slides in order, and each
sheet as tab-separated rows. Up to five documents of 25 MB each per message,
and 100,000 characters from each; the transcript still shows your message as
you wrote it.

**Image editor.** On the Mac and iPhone, click or tap an attached or pasted
image in the composer to edit it before it goes out: rotate it, crop it (free
or to a fixed aspect), black out what the agent shouldn't see, draw freehand,
and drop numbered pins, boxes and arrows, each with a note. The agent gets the
image with the edits applied (redacted pixels never leave your device) and the
notes as a numbered list. Edits stay with the draft until it's sent, and the
original image stays in the draft so they can be changed or undone.

---

## References in chat

When an agent mentions something Argus knows about (another agent, a
session, a proposal, a pull request, a Linear issue, an automation run, a
GitHub Actions run, a commit or a teammate), it links it as `[name](argus://…)`. Every client draws
the link as a pill that opens that thing's screen. Argus's tools hand agents
these links (`spawn_agent`, `list_agents`, `list_sessions`, `emit_proposal`,
`linear_search_issues`, `watch_pull_request` and others), and every agent is
told to use them and to call agents by name, not by id. Replies posted to
Slack are the exception, because Slack can't open `argus://` links.

Agents still write bare ids sometimes, so when a turn ends Argus links what
they missed. It only links a mention when it can tell for certain what it is:

- an agent or session id, in full or its first 8 or more characters, that
  matches one this computer runs; the link shows its name
- a GitHub pull request URL or `owner/repo#123`, and a bare `#123` when the
  session's project has exactly one GitHub remote
- a GitHub Actions run URL (`…/actions/runs/<id>`, with or without its job or
  attempt)
- a Linear issue URL, or an identifier like `ARG-311` whose team is in your
  connected Linear workspace
- a commit SHA of 7 or more characters that exists in the session's checkout

Code spans, code blocks and links that are already there stay as they are.

Under the message, each agent, session, proposal, pull request, issue and run
it links gets a live card, in the order they're mentioned: an agent's status
and task, a session's branch and changes, a proposal with its Start and
Dismiss, a pull request's state, checks and review, an issue's status, a run's
outcome. Cards update as things change, and the thing whose chat you're in
gets none. After six cards the rest fold into "N more". Commits, branches,
teammates, automations and devices stay pills. Automation reports that list
proposals or sessions use the same cards.

A GitHub Actions run gets a card that follows it live: the workflow and run
number, its status and elapsed time, a progress bar and its jobs, failed first,
each with the step it's on or the one that failed. It refreshes every 10
seconds while the run is queued or running and the card is on screen, through
the same shared reads as the Actions tab, and stops once the run finishes. A
pull request card does the same for its checks while they're pending or
failing. When an agent runs `gh run watch <id>` or `gh pr checks <n> --watch`,
the run's or pull request's card shows under that tool call while it waits.
Tapping a run opens it in the git panel's Actions view; a run in a repository
none of your projects has opens on GitHub.

## Git workflow

A real git workflow lives inside Argus:

- **Branches** — create, switch, delete; sessions branch from your
  configured base branch automatically.
- **Worktrees** — one per session; managed for you.
- **Diff viewer** — file- and hunk-level, side-by-side or inline, with syntax and changed-word highlights, line wrapping, and image and Git LFS diffs.
- **Hunk-level staging** — accept individual hunks, reject others, and
  refine before committing.
- **Commit & amend** — commit from the UI.
- **Timeline** — every prompt an agent runs snapshots the session's files,
  so the Git panel's **Timeline** lists each turn, newest first, with its
  prompt, agent, time and what it changed; pick one to see its diff.
  **Restore to This Version** puts the files back to where that turn ended
  (untracked files included, ignored ones left alone) while the
  conversation stays as it is, and **Undo Restore** takes it back until the
  next turn starts. Restoring waits until no agent in the session is
  working. On the iPhone it's on the session's screen, restoring with
  control.
- **Line attribution** — Argus remembers which lines an agent's edits wrote
  and which a person changed afterwards. Saving in the code view, or any
  change made between agent turns, marks the lines it touched as human;
  marks follow their lines as the file changes around them. The code view's
  gutter shows a dot for an agent's line and a bar for a person's, with a
  legend and counts in the status bar; the uncommitted and branch diffs
  label each run of added lines and show the counts in the file's header.
  The iPhone and Android diffs mark the lines the same way. Attribution is
  kept on your computer, never in the repository; lines changed mid-turn by
  other means (a script, a formatter) carry no mark.
- **Stash** — list, apply, drop, branch from a stash; stash with or without
  untracked files, keep staged changes, or stash only some files. **Save
  Snapshot** stashes a copy and leaves the changes in place.
- **Push, pull and sync** — Push picks the remote, the branch name there,
  which tags go along and a lease-protected force push; a branch without an
  upstream is published. Pull suggests the upstream, the session's base and
  each remote's main branch, with merge, rebase or fast-forward.
- **Branches, tags and remotes** — New Branch can track its start, be
  pinned and record a parent for pulls; Delete Branch warns about commits
  only it has and can delete its remote branch too. Remotes are added,
  renamed and repointed from the sidebar.
- **Git sidebar** — branches in folders, with protected, pinned and the
  base branch first; worktrees, archived branches (also ones that are gone),
  remotes, tags and submodules, and a filter for all of them. Long lists show
  Show More. Drag a branch onto another to merge it (⌥ rebases), a remote
  branch onto a branch to pull, a branch onto a remote to push; each asks
  first. Double-click checks out, and when changes block it Argus offers to
  stash or discard them. A worktree session lists its refs too, with what it
  can't do there switched off.
- **Stashes, Reflog and Branches Review** — a stash's files over the
  picked file's diff, with apply, pop, drop and a new branch from it; where
  HEAD has been, with each entry's commit and changed files, reset to it or
  branch from it; local branches sorted into merged, stale and active, to
  delete in bulk.
- **Changes** — the commit composer over the changed files, beside the
  picked file's diff. Space stages the selection, ⌘A selects every file,
  Shift-arrows extend it, Return or a double-click opens the file, and the
  filter narrows the list. Stash only the files you pick, save their changes
  as a patch, or apply one. Narrower than two columns, and in the side
  panel's Diff tab, the files sit over the diff with a gap to drag between
  them; the Diff tab leaves the commit to the git view.
- **History** — the commit graph beside the selected commit's changes
  and file tree, fast however long the history. Return or a double-click
  checks out a commit after asking (in the project root), ⌘A selects
  every commit, ⌘C copies the selected SHAs, Shift-arrows extend the
  selection. Cherry-pick, revert, reset, reword, squash, drop and rebase
  interactively from a commit's menu; on a session's branch, the commits
  its base already has are dimmed. Compare takes any two branches, tags or
  commits, says whether merging would conflict, and opens each changed
  file into its diff, where you can leave review comments.
- **Blame** — who last changed each line of a file and in which commit,
  fast for files of any length, with newer changes tinted more strongly.
  The file list sits beside the file (one at a time when narrow). Click a
  change's commit to see the file before it, step back and forward through
  its revisions, ⌥-click a line to open it in the code view, ⌘C copies the
  selected lines, and a line's menu shows its commit in History. File
  History and Compare open Blame at any revision.
  In the Mac code view, the status bar names who last changed the line
  you're on, when, and why; click it for the commit in History. Inline
  blame (Settings → Editor) shows the same at the end of the line.
- **Merge & rebase** — Argus runs them for you and surfaces conflicts
  where you commit: both versions side by side above the merged result,
  which you can edit and save as the resolution, or keep one side whole.
  A merge can squash the branch into one commit.
- **Pull request** — open a draft PR directly from the session.
- **Pull request state** — a session whose branch has a GitHub PR shows
  GitHub's PR icon next to it in the session list: green when open, grey
  for a draft, purple once merged, red when closed. On a computer, click it
  to open the PR.
  Argus checks every few minutes, when you come back to the window, and
  right after a push or a PR action from Argus. It needs the GitHub CLI
  (`gh`) signed in; without it the icon simply doesn't appear.
- **GitLab** — a project whose remote is on GitLab gets the same for its
  merge requests: the state icon, the Pull Requests list and detail
  (pipeline jobs as checks), opening a merge request, and watching. It goes
  through the GitLab CLI (`glab`): run `glab auth login`, and
  `glab auth login --hostname <host>` for a self-hosted instance — Argus
  recognises gitlab.com, any host with `gitlab` in its name, and every host
  `glab` is signed in to. GitLab sets merge-commit or fast-forward per
  project, so merging from Argus takes the project's method; only squash is
  chosen per merge.

---

## Cross-project sessions

One change often spans repositories — an API and the app that calls it. Link
the other project in a message's composer and Argus offers to make the
session a **cross-project session**: each linked project gets a git worktree
on the session's branch name (an existing branch of that name is checked
out), set up by that project's own settings. A project that was only a
related project is added to the sidebar, since it now holds a session.

- **The agent works in all of them.** Its working directory stays the
  session's own worktree, so setup, terminals, run commands and the runtime
  views behave exactly as before; the other worktrees are opened beside it
  (`--add-dir` for Claude Code, writable roots for Codex), and its prompt
  lists every repository's worktree and branch. Idle agents restart onto
  them right away; a busy one picks them up on its next start.
- **Each repository lands on its own.** The Mac's git panel lists the
  repositories above the refs, and the phone's Changes screen does the same;
  picking one opens that repository's changes, commit, push, merge and pull
  request. A merge or pull request in one never touches another.
- **One session in the lists.** The linked repositories' worktrees sit under
  the session rather than as sessions of their own; its sidebar row says
  how many repositories it spans.
- **Deleting it cleans up everywhere**: every repository's worktree (and,
  when asked, its branch) goes with the session. Deleting one linked
  repository's worktree on its own unlinks just that one.

Agents make them too: `create_session` takes `linked_projects` to start one
spanning several repositories, set up before its agent starts, and
`link_session_project` links another repository to a running session — what
an agent reaches for when a ticket turns out to touch a related project.

Single-repo sessions are unchanged on disk and on the wire; an older app sees
a cross-project session as its first repository, and each linked repository
as a session of its own project.

## Remote access

Reach your projects and agents from a phone or any browser. Argus runs a
gateway on your Mac; a paired device connects straight to it and the
traffic is end-to-end encrypted (Noise IK), so a tunnel only ever sees
ciphertext.

- **Ways in** — devices on your network, and on your tailnet, connect
  directly by IP. A computer linked to your Argus account gets its own
  **managed tunnel** for access from anywhere, with nothing to set up.
  Phones try every address at once, keep the fastest that works, and move
  to a faster one when the network changes.
- **Argus account** — sign in on the iPhone app or Argus for Mac (Apple,
  GitHub or an emailed code) and the computers on your account show up
  with their current addresses, online or offline, with no QR per
  computer. Add one by typing the code it shows and comparing a 6-digit
  code; see [Accounts](accounts.md).
- **Grants per device** — paired devices are monitor + approve by
  default. **Control** lets a device drive agents and land their work —
  commit, push, merge, open a pull request, author an automation.
- **Background push** — wakes paired phones and browsers with a real
  notification when they aren't connected.
- **Alerts per device** — each device chooses whether it's alerted when an
  agent **needs you** (a prompt, question, plan or error) and when it
  **finishes**: say, the Mac gets both and the phone only what needs you.
  The computer never sends a phone a category it turned off.
- **Live Activity** — the iPhone shows working agents on the Lock Screen and
  in the Dynamic Island, with Approve and Deny for permission prompts.
- **Android app** — pair an Android phone with your computer to follow
  and steer agents, answer permission prompts straight from the
  notification, and keep working agents on a home-screen widget.
- **Search on the phones** — the iPhone and Android apps' Home has a
  search button: type part of a name and it finds agents, sessions (by
  name, branch or project) and teammates (by name or handle), matched the
  way the Mac's command palette matches, and opens the one you tap.
- **Integrations from the phones** — with Control, connect or disconnect
  the computer's Linear and Figma with an API key and its Slack bot with
  its tokens; see [Integrations](integrations.md).
- **Boot and shut down devices from anywhere** — with Control, the
  iPhone, Android and web clients list the computer's shut-down
  simulators and emulators too. **Boot** starts one and opens it once
  it's up; **Shut Down** in a device's menu asks first, and says so when
  an agent is using it.
- **Phone or tablet** — the web client is one column on a phone and
  splits into a two-pane layout on an iPad or a desktop browser, with the
  session list beside whatever you have open.
- **Offline reading** — the iPhone app keeps the transcripts, changes
  and diffs, pull requests and inbox you looked at last, encrypted on the
  phone and unreadable while it's locked. With the computer out of reach
  (asleep, or you're on a train) they stay readable, even after a
  restart, under a "Saved · 12m ago" pill. Replies and permission answers
  wait on the phone and go out when the connection is back. Unpairing a
  computer deletes what was saved from it.
- **Handoff** — the iPhone app and the Mac advertise whatever session
  you have open to each other, so you can pick an agent up on the phone
  from the lock screen and put it back down on the Mac from the Dock.
- **Revoke** drops a device's pinned key and kills any live session
  immediately.

Off by default; turn it on under **Settings → Remote access**. See
[App settings → Remote Access](./app-settings.md).

---

## Working across several Macs

Argus attaches to more than one host at once. Each call is routed to the
machine that owns its subject — the session, agent, terminal or repo it
names — so one window can drive your laptop and a Mac mini in the corner
at the same time, with both sets of projects in the sidebar.

- Pair another Mac with the **Admin** grant to hand it the keyboard.
- A host that goes offline leaves what it already loaded on screen;
  anything new fails loudly rather than silently hitting the wrong Mac.
- Projects registered on a remote host stay on that host — they are
  paths on a different disk.
- **Forward a remote dev server to your localhost.** Runtimes lists each
  run's ports with a **Forward** button, and the session browser has
  **Open in Your Browser** for the page it shows. The port opens on
  `localhost` on this Mac (another free port when that one is taken),
  carried over the same encrypted connection, so your own browser and
  devtools reach it. Only this Mac can use it — it listens on loopback —
  and it ends when you stop it, the session is deleted or the host is
  detached. It needs the **Admin** grant, so phones and huddle guests
  never get it.

---

## Huddles — sharing one session

Hand someone a temporary link to exactly one agent and one device. They
open it in a browser and watch the transcript and the live simulator
alongside you until you end the huddle.

- The guest's grant is **scoped to that one agent and device** and dies
  with the room.
- Guests never see your other projects, sessions, automations or
  proposals.
- Everyone sees who is typing — you and the guests both — so two people
  don't send the agent the same thing at once. Presence only: no draft
  leaves the browser writing it.
- The device says who is driving it, and flags anyone whose taps are
  being refused — contention over one simulator is visible to everyone
  rather than only to the person it's happening to.
- **A side chat** for the people in the room, so "which build is this?"
  doesn't send anyone back to Slack. The agent never sees it: it isn't in
  the transcript or its context. Like the room, it lives in memory only
  and goes when the huddle ends.

---

## Slack

Mention the Argus bot in a channel or message it, and an agent starts in
the right project. Its progress, final reply and Approve / Deny prompts come
back in the Slack thread, and replying there steers it. One thread is one
session. Only the people you allow can use it.

See [Integrations](./integrations.md#slack) for setup.

---

## Argus Server — the headless host

Argus Server is Argus with no window: the whole service layer —
agents, worktrees, terminals, simulators, the gateway — on a machine
nobody is sitting at, typically a Mac mini, so agents keep working while
your laptop comes and goes.

- A native Mac app with its own app id and its own state, so a server and
  a desktop can run on the same Mac.
- The gateway is forced on: it is the only way in.
- Serves the web client to phones and browsers itself.
- Menu bar item only — no dock tile, no window. Pairs devices with a QR
  code, links to your Argus account and approves joins from the menu.
- Opens at login, comes back after a crash, and updates itself when no
  agent is running.

See [Argus Server](./server-app.md).

---

## Automations

Work Argus starts on its own: triggers on a schedule or a signal,
proposals queued in an inbox for you to accept, mark as done or dismiss, and an
autonomy ladder that decides how far a run may go unsupervised.

Signal sources today are GitHub issues and pull requests and GitLab issues
and merge requests natively, plus
anything an agent can reach over MCP (e.g. Linear).

Automations can also run on a Slack message and post their reports to a
Slack channel.

See [Automations](./automations.md) for the full story.

---

## Teammates

Named agents that stay around: each has a persona you write, one memory
everything it does shares, automations as its duties, and conversations you
can come back to from the Mac or the phone. Start one from the
gallery, or move an automation you already have into one.

See [Teammates](./teammates.md).

---

## Cloning a repository

**Clone Repository** — next to Add Project in the sidebar's + menu, the File
menu, Home and the command palette, and under + on the phones' Home — turns a
URL into a project. Paste an https URL, an ssh address
(`git@github.com:owner/repo.git`) or `owner/repo`, which clones with `gh` when
it is installed (so private repositories use your GitHub sign-in) and from
`https://github.com/owner/repo` otherwise. Pick the folder it goes in and the
folder name (the repository's name unless you change it); Argus checks the
address and that the folder is free as you type.

The clone shows its phase and progress as it runs, can be cancelled (the
partial folder is removed), and is added as a project and opened when done.
On the Mac you can then review a project config, as with Add Project. On a
phone the folder is on your computer, so it offers the last folder you
cloned into and the folders your projects are already in. The folder offered
first is the **Clone location** setting — see
[App settings](app-settings.md#projects).

---

## Skills

**Skills** (the sidebar's foot on the Mac, More on the phones) lists every skill
the runners load on the computer: a folder with a `SKILL.md`, read from
`~/.claude/skills` and `<project>/.claude/skills` for Claude Code, and
`$CODEX_HOME/skills` (`~/.codex/skills`) and `<project>/.codex/skills` for
Codex. Each row shows the skill's name and description from its frontmatter,
its runner and where it came from; your skills come first, then each project's.

**Install Skill** takes:

- a git URL (anything Clone Repository takes) with an optional folder inside
  the repository, or a GitHub link straight to that folder
  (`https://github.com/owner/skills/tree/main/review`); it is cloned shallow;
- a gist URL (`https://gist.github.com/you/<id>`);
- on the Mac, a folder or a `.skill`/`.zip` file. Phones install from a URL
  only: a folder or a file is a path on the computer.

It installs into your skills (every project) or one project's, for Claude Code
or Codex. The source must hold a `SKILL.md` (or exactly one skill a folder or
two down; with several, Argus names them so you can pick one); archives that
write outside their folder are refused. Installing over a skill of the same
name asks first. The skill's folder is named after its frontmatter `name`.

Argus records where it came from in `.argus-skill.json` inside the skill's
folder (the source, the folder in it, the branch and the commit), so
**Update** fetches it again and replaces the files, and reports when nothing
changed. A project skill's record is checked in with it, so teammates can
update it too. **Remove** deletes the folder after asking. Installing,
updating and removing from a phone needs control.

**Share** publishes a skill through the computer's `gh` as a gist (secret or
public; a gist holds no folders, so a skill with `scripts/` or references goes
to a repository) or as a new GitHub repository (private or public), and hands
back its link, which Install Skill takes as is. On the Mac, **Export as .skill
File** saves it as a zip anyone can install from a file. The skill's `.git` and
`.argus-skill.json` are left out of all three. Sharing from a phone needs
control.

---

## Blueprints

Your own recipes for new projects. Pick a blueprint, type a name and a
description, and Argus creates the GitHub repository, clones it, adds the
project, links your reference apps and starts an agent that sets it up the
same way. Blueprints can be generated from existing projects.

See [Blueprints](./blueprints.md).

---

## Custom widgets

Home Screen widgets you describe in a sentence and the Assistant builds: open
PRs waiting on you, CI on main, a release countdown, this week's agent spend.
Start from a template on the Widgets screen (More › Widgets on the phones,
Settings › Widgets on the Mac, Windows and Linux) or tap New widget, tailor
the prompt, and send it. Each version shows as a preview card with Undo.

- **Data on your computer.** A widget's data comes from a shell command run
  in a project (`gh pr list --json …`), an MCP server your agents already
  load (Linear, PostHog), Argus's own agents, sessions, usage and
  automations, or fixed values. Your computer runs it every 15 minutes (5 at
  the least, or only when asked) and sends the phones only what the widget
  shows.
- **Commands wait for your yes.** The chat asks you to approve the exact
  command before it ever runs unattended, and asks again whenever it
  changes. A command has 30 seconds to print JSON; a failed refresh keeps the
  last values and the Widgets screen offers to fix it.
- **One OS widget.** On iPhone and Android, add **Argus Custom** to the Home
  Screen and pick which of your widgets it shows, small, medium or large. The
  Mac shows iPhone widgets on its desktop; Windows and Linux build and
  manage widgets but have no widget surface of their own.

---

## Triaging sessions

Every session in the sidebar, on the phone and in the browser has a menu
(right-click on the Mac and in the browser, long-press on the phone) for
keeping the list in order:

- **Status** — To Do, In Progress, In Review or Done, shown as a small circle
  on the row, with an optional one-line note under the title ("Waiting on
  CI"). Without a set status a session follows its pull request: open reads as
  In Review, merged or closed as Done. **Mark as Done** folds it away under
  Done; **Move Back to Active** brings it back. Agents set it too, through the
  `set_session_status` MCP tool.
- **Mark as Unread** — keep it under Needs you until you open it again, as a
  session whose agent finished while you were away does. **Mark as Read**
  clears it without opening it.
- **Snooze** — hide it until a time, when it comes back with a notification.
- **Archive** — hide it from every list, Needs you included, until you
  restore it from **Archived** (the **N archived** row under the sessions, or
  Home on the phone). The branch and chats stay, and deleting is still its
  own action; when everything in it is pushed, archiving also pauses it, so
  its folder goes too. It also clears the session's unread mark and snooze,
  so nothing brings it back on its own.
- **Pause** — remove its folder and keep the session, once everything in it
  is on the remote. A paused session keeps its chats, branch and pull
  request; **Resume** checks the branch out again and runs setup. Sessions
  idle for a week are paused on their own. See
  [Paused sessions](./app-settings.md#paused-sessions).

## Project folders

Group projects in the sidebar with folders. **New Folder** sits next to adding
a project; each project's menu has **Move to Folder** (a folder, a new one, or
**Remove from Folder**), and on the Mac, Windows and Linux you can also drag a
project onto a folder, or out of it to the top level. Drag a project onto
another project to sort it: it lands just before that one, in its folder or at
the top level, wherever it's dropped (on the Mac, Windows, Linux, the browser
and the iPhone and iPad; on Android, **Move Up** and **Move Down** in the
project's menu). Folders sort the same way: drag one onto another folder to
put it just before it (on Android, **Move Up** and **Move Down** in the
folder's menu). Folders always sit above the projects next to them.

Folders nest, up to four levels deep: a folder's menu has **New Folder Inside**,
and **Move to Folder** moves a folder into another one or back to the top level.
On the Mac, Windows, Linux, the browser, the iPhone and the iPad you can also drag a folder
onto another folder to put it inside, or between folders to move it there. A
folder can't go inside itself or one of its own subfolders. Each folder
collapses on its own, and collapsing one hides everything inside it.

A folder's menu renames or deletes it. Deleting a folder moves what was in it,
its projects and its subfolders, up into the folder around it (or the top
level), in its place. No project is ever removed.

A folder's menu also has **Color** and **Icon**: tint it with one of the
project colours, and swap the plain folder for a briefcase, house, flask, star,
globe, phone, server, book, code, heart, bolt or paintbrush. **Default** puts
either back.

Each project's menu has **Color** too, with the same colours. A project gets
one from its path until you pick one; **Automatic** goes back to that. The
colour you pick shows wherever the project does: its badge in the sidebar,
tabs, chips and on the phone's home screen.

Folders, the order of projects and folders, their looks and project colours belong to the computer, next to its
project list, so the phone, the browser and every Mac, Windows or Linux app
attached to it see the same. Whether a folder is collapsed is each device's own
choice.

## Project icons

A project shows its own icon in the sidebar and on the home screen when Argus
can tell which one it is, and its initials otherwise. Argus looks only at files
the repository tracks, in this order:

1. An app's declared icon: an Xcode `AppIcon.appiconset`, an Expo `app.json`
   `icon`, a Tauri `src-tauri/icons/icon.png` or an Electron `build/icon.png`
2. Android's launcher icon, `res/mipmap-*/ic_launcher.png`
3. A web app's large icons: `apple-touch-icon.png`, Next.js `app/icon.png`,
   `logo512.png`, `android-chrome-*.png`, `favicon*.png`
4. `favicon.ico`
5. An `icon.png` or `logo.png` at the root

Icons inside dependencies, examples, fixtures, tests and templates are
skipped. A candidate must be a PNG (or an ICO) that is square, at least 32
pixels and not blank. Otherwise Argus tries the next one, and keeps the
initials if none qualifies. The icon is found by the computer, so the phone and
the browser show the same one. Argus remembers what it found, across restarts
too, and looks again once a day, so a changed icon shows up within a day.

## Scratch pads

An agent for one-off work that belongs to no project — a quick script, a
question about several repos at once, a throwaway experiment. Each scratch pad
gets its own folder under `~/.argus/scratch-pads/`, outside every repo, and
stays in the sidebar until you delete it. Deleting one removes its folder.

Create one with the **+** next to **Scratch pads** in the sidebar, from the
command palette, or from the Projects screen on the iOS app.

### Triage a problem

When Argus itself misbehaves — a tunnel that won't come up, a simulator that
won't stream — **Triage a Problem with Argus** in the command palette, or the
stethoscope on any entry in **Notifications**, starts a scratch pad with a
read-only agent. It gets the app version and build commit, the settings that
shape behaviour (never tokens, URLs, paths or names) and snapshots of the host
logs, reads the Argus source for that exact build and searches known issues.
It answers with a diagnosis and a draft GitHub issue plus a pre-filled link;
nothing is posted until you say so. On the iOS app, swipe right on a
notification or use the button at the bottom of Notifications.

---

## Usage

**Usage** in the sidebar shows how much of each plan is left. For Claude
that is the 5-hour session, the weekly caps and monthly spend, with a section
per signed-in account. Codex shows its session and weekly windows, Cursor its
monthly allowance (with Auto and API usage apart), Grok its current
subscription period, OpenCode Go its session, weekly and monthly allowance
(with an OpenCode Go API key) and Antigravity its model quotas, each read with
the sign-in its CLI saved. Every window says when it resets and whether you
are spending ahead of or under pace. Apart from OpenCode Go, API-key sign-ins
have no plan limits. Gemini and the other agents don't report their plan, so
they show up only in cost and tokens.

The **Cost** and **Tokens** tabs cover every runner over the past 24 hours,
7, 30 or 90 days: a daily (or hourly) chart split by runner, totals, how much
caching saved, a split by input, cache reads, cache writes and output, and a
breakdown per runner and per model. Claude Code, Codex, OpenCode, Antigravity
and Grok are read from their own history files on this machine, including
work done outside Argus (point `OPENCODE_DATA_DIR` or `ANTIGRAVITY_DATA_DIR`
at other data folders, comma-separated); Cursor is read from your account
through Cursor's API, with the last totals kept for when you're offline. The
other agents are counted from the turns Argus ran, starting with this
version. Costs are what the agent reported where it reports one, otherwise
estimates at API list prices — what the same work would cost billed per
token — once the price list has downloaded.

Requests run in Claude's fast mode or on Codex's fast and ultrafast service
tiers are priced at those tiers' rates. A **Speed** split shows tokens and
cost per tier, and **Premium** is what they cost above standard rates (part of
the totals, not on top). Pick a model in the breakdown to see its own trend,
cache hit rate and where its price comes from.

**Model prices** lets you set a model's price by hand, per million input,
output, cache-read and cache-write tokens; blank cache rates use the input
rate and `0` means free. A saved price replaces the list price for all of
that model's history, and also the cost a runner reported for it. **Map to**
counts one model as another — a preview under its released name, say: its
tokens and cost move to that model and use its price. Prices are kept on the
computer, so every client shows the same figures. Which models count at all
is an [app setting](./app-settings.md#usage).

On the Mac and the iPhone, several Claude accounts show as one pool: a card
per window with how much of the pool is left and a bar with a segment per
account, soonest session reset first. The card says when the next reset
lands and how much it gives back, and that part of the bar is striped. An
account with no weekly quota left has nothing to give its session. Tap a
segment or an account to see its plan and resets. An unpriced model's detail
has **Set price**, which opens Model prices with that model added; on the
phone, editing prices needs control access. **Counted models** next to
Model prices edits which models count, on the iPhone too. Type `/usage-limits` in the chat
composer to see the agent's own limits above it without sending anything,
and turn on **Show usage limits in agent details** to keep them in the Mac's
session details. On the Mac, `C`, `T` and `L` switch tabs, ⇧⌘1–4 pick the
range and Escape goes back.

---

## MCP server

Argus exposes its own primitives — sessions, agents, files, projects,
terminals, merges — over the Model Context Protocol, so an agent can
spawn and drive sibling sessions. Automation runs are gated: a `propose`
automation is refused `create_session` and `spawn_agent`.

An orchestrator can hand a child agent its own devices for the run —
`spawn_agent`, `spawn_agents_batch` and `create_session` take `devices`
(simulator UDIDs or names, Android serials — a device host's too), so one child can test on an
iPhone and an iPad at once. The child's system prompt lists every device it
holds, and no other agent is given them until it ends.

A change that spans repositories gets one session, not one per repo:
`create_session` with `linked_projects`, or `link_session_project` on an
existing session, makes it a [cross-project session](#cross-project-sessions).

### Callbacks from child agents

An orchestrator doesn't have to block in `wait_for_agent`. Pass
`notify_parent: true` to `spawn_agent`, `create_session` (with a `prompt`) or
`spawn_agents_batch` (per entry, or once for the whole batch), and Argus posts
a short note in the orchestrator's chat each time that child stops: its turn
ended, it is waiting on a permission, question, secret or plan approval, it
errored, or it exited. The note names the child with a link, says why it
stopped and where its branch stands (commits ahead of and behind its base,
uncommitted changes), and points at `get_agent_result` and
`read_agent_transcript`. It never quotes the child's output.

- It is off by default, so an agent that hands off an unrelated fix isn't
  called back about it.
- A child calls back once per stop until the orchestrator passes
  `notify_parent: false` to `send_agent_message`. `notify_parent: true` there
  arms a child that wasn't; leaving it out keeps what the child had.
- Argus waits until the child has stayed stopped for about 5 seconds, and
  children that stop within that window share one note. An idle orchestrator
  starts a turn on it; a busy one gets it when its turn ends.
- No note while the orchestrator is waiting on that child, once it has read
  the child since it stopped, or when the orchestrator no longer runs. It is
  never resumed for a note.
- The arming survives an Argus restart: a child that stopped while Argus was
  closed calls back once its orchestrator is back.

The note shows in the orchestrator's chat on every app with an
**Argus · Child agents** badge.

### Setting a session's status

An agent can call `set_session_status` to say where its session's work
stands — `todo`, `in_progress`, `in_review` or `done` — with a one-line
`note`. It sets its own session unless it names another one. The status and
note show on the session's row everywhere, and Done folds it away.

### Watching a pull request

An agent that opened a pull request can call `watch_pull_request` and end
its turn. Argus checks the PR every two minutes and messages the agent when
a check fails (with GitHub's failure annotations and the end of the failing
job's log, or the end of a failed GitLab pipeline job's trace), when the checks that gate the merge all pass, when the branch
conflicts with its base, or when someone comments or reviews. Your own
comments don't count — the agent posts as you. Messages wait in the agent's
queue if it is busy. Watching stops when the PR merges or closes, or when
you turn it off.

You can start or stop it yourself from the session's pull request icon in
the sidebar (right-click it) or the session's menu on the phone. A watched
PR shows an eye next to its icon. If no agent is running in the session when
something changes, you get a notification instead. Watches live in memory,
so restarting Argus ends them.

### Asking for a secret

An agent that needs a token, password, PIN or pairing code (an `adb pair`
code, an Expo or GitHub token) calls `request_secret` rather than asking in
chat. A card with a secure field opens beside the call on the Mac, the phone
and in the browser. What you type never enters the transcript. The agent
gets the path of a file only you can read, deleted after 24 hours (or
sooner, if the agent asks for less). It can also ask for the value to be
set as an environment variable on one of the session's run commands. That
variable lives in memory and is gone when Argus restarts. Decline, and the
agent is told to carry on without it and not to ask in chat. Agents running
an automation can't ask, and huddle guests see the card but can't answer it.

---

## Messages while an agent works

A message you send while an agent is working joins its turn at the next step,
the way typing does in Claude Code's terminal, so a follow-up question doesn't
wait for a long build or test run to finish. To hold it until the turn ends
instead, use **Send After This Turn**: ⌥↩ or the send button's menu on the
Mac, a long press on the send button on the iPhone and Android, Alt+Enter in
the web client. Queued messages show in the chat, where **Send now**
moves one into the running turn.

A message waits for the turn anyway while the agent is asking you something,
while it is paused or restarting, and for ACP agents, which can't take a
message mid-turn.

---

## Permissions

- Every tool call an agent makes asks for approval if it isn't already
  allow-listed.
- Inline approval — the agent isn't halted; the prompt appears beside
  the tool call and the agent waits for your response.
- "Always allow" patterns persist for the rest of the session (or until
  you revoke them).
- Default permission mode is configurable in App settings:
  `default`, `acceptEdits`, `bypassPermissions`, `plan`.

---

## Orchestration tree

- Visualises agents that have spawned subagents to delegate work.
- Live: subagent status updates in real time as they run.
- Per-agent model swapping — change the model on a running agent
  mid-conversation.
- Persisted history — long-running conversations are saved to disk and
  can be resumed across app restarts.
- Pinned chats — pin a chat from its tab's menu (or a saved chat) and
  Argus resumes it on its own whenever the host restarts: same session,
  conversation, runner, model, permission mode and effort, under the same
  tab, idle until you send something. Stopping or closing a pinned chat
  keeps it pinned; unpin it to stop it coming back. A pinned chat whose
  session or worktree is gone is unpinned, with a notification.
- Stopped agents — an agent that stops on its own (out of disk space,
  crashed, killed, usage limit, signed out) keeps its tab and says why
  above the composer. **Resume** brings it back in the same tab on the
  same conversation, or just send a message and it resumes first. While
  the disk is still full it waits for you to free up space. An agent that
  stopped before its conversation began offers **Start New Agent** instead.

---

## Onboarding

First launch is two screens: a welcome explaining what Argus does, and a
telemetry choice. Everything else happens in place.

- **Setup cards** — anything missing on your Mac (the `claude` CLI, a
  signed-in Claude account, git, a git identity, notification
  permission, optional device tooling) shows up as a card on the home
  screen with a one-click fix, and disappears once resolved.
- **Accounts** — **Settings → Accounts** lists every runner's sign-in:
  your Claude accounts, then Codex, Cursor, Gemini CLI and the rest, each
  Not installed, Not signed in or Signed in (with the account when its CLI
  says), with Install, Sign In, Sign Out and Check Again. See
  [Accounts](app-settings.md#accounts).
- **ACP Registry** — **Settings → LLM → ACP Registry** lists the
  agents in the Agent Client Protocol registry (Amp, Cline, Devin, Junie,
  Kilo, Pi and dozens more) with their license and repository. Add one and
  it becomes a runner in every picker: a binary downloads and is checked
  against the registry's checksum, an `npx` or `uvx` agent starts on demand.
  Update and Remove sit on the same row, and the phones can do all three.
  See [ACP Registry](app-settings.md#acp-registry).
- **Runner logos** — every runner picker, the Accounts page and Set Up a
  Runner show each runner's own logo, tinted to the theme. A runner without
  an official mark, or your own ACP agent, shows a generic terminal glyph.
- **Tools** — device tooling is opt-in from **Settings → Tools**.
  Turning a tool off hides its UI surfaces and disables its IPC
  handlers so Argus stays focused on what you use.
- **Project config generation** — Argus inspects your project and either
  proposes a sensible default (Quick generate) or asks the `claude` CLI
  for a tailored config (Generate with Claude). Both modes show the
  proposed config for review before saving it on your Mac.
- **Import from Claude Code** — next to Add repository, Argus lists the
  repositories you've used the Claude Code CLI in, with their chat count
  and last activity, and adds the ones you tick as projects. Their CLI
  chats then show up in each project's history.
- **Import from Conductor** — a repository with Conductor settings gets
  its setup script and run actions turned into a project config, and the
  workspaces Conductor made show up as sessions. See
  [Coming from Conductor](./coming-from-conductor.md).

---

## Tools

Argus's device tooling ships as opt-in tools so the base install stays
lean. Each tool's assets — native bridge binaries, the conductor CLI
tree, the scrcpy server — ship bundled with the app. Updating Argus
updates the tool assets atomically; there are no separate tool versions
or update prompts.

| Tool                    | What it adds                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| **Device recording**    | iOS Simulator + Android emulator screen capture in the runtime panel.                                    |
| **Device UI inspector** | View hierarchy, accessibility, and layout overlays on whatever device is connected. Builds on recording. |
| **Device control**      | Drive devices via `conductor` — taps, keyboard, deep links, navigation.                                  |
| **Device debug**        | Live device log streams and one-shot probes in the Debug panel. Builds on control.                       |
| **macOS apps**          | Mirror, click and type into a window of an app on this Mac, and let agents drive it. Off by default.     |

Toggle tools under **Settings → Tools**. A project that doesn't use
any device tooling can mask tools off for that project via its
`tools.disabled` setting — see
[Project settings](./project-settings.md).

---

## Auto-update

Argus checks for updates in the background and prompts you to relaunch
when one is ready. Three release channels are available — `latest`
(stable), `beta` (release candidates), and `alpha` (pre-releases from
any branch). Stable users see only stable builds; switch channels under
**Settings → Advanced → Update channel** (internal testers only — alpha
and beta builds can break your install).

---

## What Argus deliberately does _not_ do

- **No cloud sync.** Sessions, worktrees, and conversations live on the
  machine that hosts them — your laptop, or your own Mac mini.
- **No mandatory account.** You sign into the `claude` CLI; Argus has no
  account of its own.
- **Telemetry stops at a headcount by default.** Argus sends one
  anonymous heartbeat per launch — a random install id and the app
  version — so we can count daily active users. Opt in to full
  analytics during onboarding (or any time from App settings) to also
  send feature-level events, errors and crashes along with standard SDK
  properties (browser/OS/screen/timezone). The raw IP is discarded
  post-ingestion, but city-level GeoIP is still derived from it before
  discard. No session replay, no DOM autocapture, no prompts, no file
  contents, no project names — full audit in
  [Telemetry](./telemetry-events.md).
- **Not your editor's replacement.** The code view, with language
  servers, is there for quick reads and fixes; the worktree is a normal
  directory on disk, one click away in VS Code, Cursor, Zed or Xcode.
- **No cloud in the path.** Remote access, huddles and the server app
  are your own machines talking to each other, end-to-end encrypted. An
  [Argus account](./accounts.md) is optional: it only helps your
  machines find each other. The [Slack integration](./integrations.md#slack)
  is your own Slack app, reached over an outbound connection from your
  machine: no relay, no open port.
