# Integrations

Argus connects to Linear, Figma and Slack itself, with its own sign-in kept
on this machine. Nothing depends on an MCP server staying signed in.

## Connecting Linear

Open **Settings → Integrations** and click **Sign in with Linear**. Your
browser opens; approve Argus there and the sign-in comes back to Argus on
`127.0.0.1:47620`. It works for any Linear workspace, signs in as you, and
refreshes itself. If your workspace requires admins to approve third-party
apps, Linear asks an admin first.

You can always paste a Linear personal API key instead. Create one in Linear
under **Settings → Security & access → Personal API keys**. A personal key
doesn't expire and only acts as you.

Argus checks the credential with Linear before saving it. Then it shows the
account and workspace you're connected as. The credential is encrypted with
this machine's secure storage in `~/.argus/integrations.json` and never
leaves the host.

If Linear later rejects it (because it was revoked, for example), the
integration is marked **Signed out**. Reconnect it from the same screen.
Disconnecting deletes the saved credential.

## Issues

With Linear connected, the sidebar has an **Issues** entry: your open Linear
issues as a board. There's a column per status and a swimlane per priority,
so what to pick up next is at the top left. Like in Linear, Triage, Backlog and
done, canceled or duplicate statuses start out as **Hidden columns** beside
the board, with their counts: click one to show it, or hide any column from
its header. Hidden columns are remembered.

**Filter** works like Linear's: pick a field, then the values it should
match, with a count next to each. Fields: team, status, status type,
assignee, creator, priority, estimate, labels, relations (sub-issue or not),
due date, created, updated, project, cycle (including **Current cycle**),
links (has a pull request) and content (text in the title or description).
Click a filter's operator to flip it between "is" and "is not", or its
values to change them. Filters are remembered per tab. Switch between issues
**Assigned** to you, ones you **Created** and ones you're **Subscribed** to.
Switch to **List** for a section per status instead.

Each card shows priority, estimate, cycle, project, linked pull requests,
labels and the assignee. **Agent on it** marks issues that already have a
session: started from the issue, or on its Linear branch.

Click a card to open the issue as a full page, like in Linear: the
description, sub-issues, related issues, linked resources (pull requests and
Figma frames), and the activity: every change to the issue and the comment
threads, with replies, reactions and subscribers. Comment or reply as
yourself. The sidebar shows status, priority, assignee, team, estimate,
cycle, colored labels and project. Click status or priority (or press `S` /
`P`) for a menu: type to filter, press a number to pick. Hover status to see
how long the issue spent in each one, priority to see who last changed it. The top
bar copies the link, ID or branch name and steps to the previous or next
issue (also `k` / `j`; `Esc` goes back to the board). **Start agent** (in the
project picked on the board) or **Open session** sits above the properties.

## Starting from an issue

With Linear connected, the start composer has an **Issue** chip. Open it to
search your issues (with no search, it lists your open assigned issues). You
can also paste a Linear issue link into the prompt and it attaches itself.

Each attached issue becomes the agent's context: the description, the
comments, and any screenshots embedded in the issue. Whatever you type in
the prompt comes after it. Leave the prompt empty and the agent just works
on the issue.

Starting in a **new worktree** gives every issue its own session and agent,
so picking three issues starts three agents in parallel. Each branch gets
Linear's own branch name for the issue, so if your team uses Linear's GitHub
integration, the pull request links to the issue and moves it along by
itself. The session shows the issue as a chip that opens it in Linear.

Starting in the **current checkout** gives a single agent all the attached
issues as context.

### GitHub issues

A project whose remote is on GitHub can start from its GitHub issues too,
without connecting anything: Argus reads them with the GitHub CLI (`gh`),
signed in as you. The issue picker gets a **Linear / GitHub** switch (just
GitHub when Linear isn't connected). With no search it lists the open issues
assigned to you; type to search the repository's open issues, or paste
`#42` or an issue link.

Each picked issue gets its own session and agent, on a branch named
`42-<issue-title>`. The agent starts from the issue's body, its comments and
the screenshots embedded in it, plus any Figma frames it links to when Figma
is connected. A pull request opened from Argus says `Closes #42`, so merging
it closes the issue. Nothing is posted on the issue when work starts or
lands, and the session's issue chip opens the issue on GitHub.

When work starts, the issue moves to its team's first "started" state. Turn
that off with **Move to In Progress** in Settings → Integrations.

## Agents

While Linear is connected, every agent gets three Argus tools:

- `linear_get_issue` reads an issue with its comments and screenshots. It lists the Figma frames the issue links to (name, file key, node id, link), for the agent to fetch with `figma_get_frame`.
- `linear_search_issues` searches issues, or lists yours.
- `linear_comment` comments on an issue as you.

They use Argus's connection, so agents don't need a Linear MCP server of
their own.

While Linear or Figma is connected, every agent's system prompt also says when
to use these tools: read the ticket and its linked frames before coding, and
run `design_compare` after the last code change (left out when device control
is off for the agent).

## Reporting back

When a session's work lands, Argus comments on its issue. The comment has the
pull request link (or the branch that was merged), the commit subjects, and a
screenshot of every simulator the session's agents are using at that moment.
Reviewers and PMs see the result without checking out the branch.

**Report back** in Settings → Integrations decides when this happens: when a
pull request is opened from Argus (the default), when the session merges, or
never. A session started by hand still gets a report if its branch name
contains the issue identifier, because Argus asks Linear which issue the
branch belongs to.

## Connecting Figma

Open **Settings → Integrations** and click **Sign in with Figma**. Your browser
opens; approve Argus there and the sign-in comes back to Argus on
`127.0.0.1:47621`. Figma only hands out tokens to an app that proves itself
with a secret, so that one step goes through `houwert.dev/argus/figma`, which
holds the secret and passes Figma's answer straight back. Nothing is stored
there, and the token refreshes itself.

You can also paste a Figma personal access token instead (**Use an API key
instead**). Create one in Figma under **Settings → Security → Personal access
tokens**, with read access to file content and comments. Personal tokens
expire, so you'll reconnect when they do.

## Designs

Paste a Figma frame link (one with `node-id` in it) into the start composer
and it becomes a design chip. Figma links in an attached Linear issue are
picked up automatically, and only go to that issue's agent.

Each of a session's frames is written into its worktree under
`.argus/design/` as a PNG at 3x and a JSON of its layers (sizes, colors,
fonts, text) and designer comments. The folder is kept out of git. Agents are
asked to build against them in a loop:

- `figma_get_frame` for the full spec, and `figma_export_assets` to export
  the frame's icons and small images into `.argus/design/assets/` instead of
  redrawing them.
- `design_compare` after each visible change. It renders the frame at the
  simulator's exact pixel size, diffs it against the screen, and returns the
  share of differing pixels with the design, the screenshot and a heatmap.
  The frame can be a whole screen or a single component: a component is
  found on the screen first and only the area it covers is compared. When it
  isn't on screen, the tool says so instead of reporting a diff.
  The latest screenshot and heatmap are kept in `.argus/design/compare/`.
- `conductor assert-screenshot <reference.png>` works on the same files as a
  pass/fail gate.

Pull requests opened from Argus end with the ticket and the design frames.
The Linear comment Argus posts shows each design next to the implementation
screenshot.

## Design viewer

Figma links open inside Argus instead of the browser: links in an issue's
description, comments and Links, the design chips in the start composer, and
the chips next to a session's name in the title bar and on its home. The
viewer shows the frame — fit to the window, zoom with the controls, pinch or
⌘-scroll, drag to pan — with the file's name and when it was last edited, and
**Open in Figma** for the real thing. Beside it:

- **Layers** — the frame's layers, indented by depth, with their size, fill
  color, font and text.
- **Comments** — what designers left on the frame.
- **Pages** — every page of the file and its frames; click one to view it.

Opened from a session, the viewer warns when the design has changed since the
session started, and **Compare with simulator** renders the frame at the
session's device's pixel size and diffs it against the screen: the share of
pixels that differ, and the design and screenshot under a slider, side by
side, or as a heatmap. The runtime panel's **Design** mode shows the same
comparison, with **Open in viewer**. The session's issue chip opens the issue
over the Issues board; **Open in Linear** is in there.

## Teammates

Mention a [teammate](./teammates.md) in one of your own Linear comments —
`@ci-fixer why does login fail?` — and it answers as a reply on that comment
within a couple of minutes. Argus looks at your new comments every two
minutes; other people's comments are never acted on.

## Automations

An automation that watches Linear fetches your assigned open issues through
this connection, before its agent starts. That costs no tokens and doesn't
depend on an MCP sign-in. Each issue carries its labels, so a playbook can
pick up only the issues labelled, say, `argus`. Without a connection, the
source falls back to asking the agent to fetch issues through a Linear MCP
server, if one is configured.

## Filing bugs from the simulator

With Linear connected, the runtime panel's title bar has a Linear button.
It takes a screenshot of the simulator or emulator and opens **File in
Linear**. Pick a team, write a title and a description, then:

- **File** creates the issue, assigned to you, with the screenshot and the
  device name under the description, and opens it in Linear.
- **File & start agent** creates it the same way and opens the project's
  start composer with the issue attached, ready to hand to an agent in a new
  worktree.

## Slack

Mention the Argus bot in a channel or message it directly and ask it
anything. By default a built-in [teammate](./teammates.md), **Argus**,
answers: it reads across your projects, answers questions directly, and for a
change works out the project and proposes it with a **Start** button, so
nothing starts until you say so. Progress, replies and permission prompts come
back in that Slack thread; reply in the thread to keep the conversation going.

Slack reaches Argus over **Socket Mode**: Argus opens an outbound connection
to Slack with an app-level token. There is no cloud relay and no open port,
so it works from a laptop behind a router, and nothing but Slack itself sits
between your workspace and this machine. You create the Slack app yourself,
in your own workspace.

### Setting it up

Each person creates their own Slack app, so every Argus install has a bot of
its own. Socket Mode hands each message to one connection only, so one app
can't be shared between computers. Name the bot after yourself (Argus
suggests **Argus (your first name)**) so teammates' bots tell apart.

1. Go to [api.slack.com/apps](https://api.slack.com/apps). Under **Your App
   Configuration Tokens**, click **Generate Token**, pick your workspace and
   copy the access token (`xoxe.xoxp-…`).
2. In Argus, open **Settings → Integrations → Slack**, check the bot's name,
   paste the configuration token and click **Create app**. Argus creates the
   app in your workspace with every scope, event, Socket Mode and
   interactivity it needs, then forgets the token. Slack expires it after 12
   hours anyway.
3. Click **Generate** next to **App-level token**. On the app's Basic
   Information page, under **App-Level Tokens**, click **Generate Token and
   Scopes**, add the `connections:write` scope and copy the token (`xapp-…`).
   Slack has no API for this one.
4. Click **Install** next to **Bot token**, install the app to your workspace
   and copy the **Bot User OAuth Token** (`xoxb-…`). If your workspace needs
   an admin to approve new apps, this waits until they do.
5. Paste both tokens and click **Connect**. Argus checks them with Slack,
   then encrypts them with this machine's secure storage in
   `~/.argus/slack.json`. They never leave the host and are never logged.
6. Settings now shows a six-digit code. Send it to the bot in a direct
   message (find it under Apps in Slack). That makes you the bot's owner.
   Until someone claims it, the bot answers nobody.
7. Invite the bot to the channels it should listen in (`/invite @Argus (Sam)`).

**Start over** forgets the created app so you can create another; delete the
old one in Slack if you no longer need it.

To create the app yourself instead, click **Create by hand**, then **Copy
manifest** and paste it into **Create New App → From a manifest**. It asks
for these bot scopes: `app_mentions:read`, `channels:history`,
`channels:read`, `chat:write`, `files:read`, `groups:history`, `groups:read`,
`im:history`, `im:read`, `im:write`, `reactions:write`, `users:read`; subscribes to
`app_mention`, `message.channels`, `message.groups` and `message.im`; and
turns on Socket Mode and interactivity. Then follow steps 3 to 7 from the
app's own pages.

### Several workspaces

One Argus can be in several Slack workspaces at once, say your own team's and
a client's. Click **Add workspace** in Settings → Integrations → Slack and
set the next one up the same way, with a configuration token from that
workspace. Each workspace gets its own app and bot, and keeps its own owner,
allowed members, default project and channel projects. That's how you point a
whole workspace at one project: give it that default project.

Pick a workspace in the list to change its settings. **Disconnect** deletes
its tokens but keeps the rest, so pasting new tokens reconnects it as it was;
**Remove** forgets it entirely. A thread stays in the workspace it started
in.

### Who can use it

Agents run on your computer with your accounts, so who may drive them from
Slack is treated like the Control grant on a paired phone. By default only
the owner can. Add other people under **Allowed members** by their Slack
member ID (in their profile → ⋯ → **Copy member ID**). Anyone else who
mentions the bot gets a polite refusal, and clicking Approve or Deny on
someone else's prompt does nothing.

### Who answers

Each workspace has a **Messages without a handle go to** setting (Settings →
Integrations → Slack on the Mac, and the computer's Slack page on iPhone and
Android):

- **Argus** (the default), or any other teammate you pick: the message
  becomes a conversation with that teammate. The built-in Argus teammate is
  created when you connect Slack, at **Propose**, looking after every project.
  It answers questions such as "are we already working on this ticket?"
  directly. For a change it names the most likely project, says why, and
  proposes it.
- **A project session**: every message starts an agent in a project straight
  away, as described under [Which project](#which-project).

A message that starts with a teammate's `@handle` always goes to that
teammate. One that starts with an `@handle` no teammate has goes to the
teammate that answers untagged messages, which says so in the thread and
suggests the closest handle: "No teammate is called @pi-reviewer, so Argus is
answering. Did you mean @reviewer?"

A follow request to Argus ("keep an eye on this", "watch this PR") isn't
answered by Argus itself: it goes to the teammate already following related
items, or the one the message names anywhere in it, which follows it on its
own duty and confirms in the thread. When Argus can't tell which teammate,
the person who asked gets a message only they can see with a button per
teammate that follows things. See [Argus, the front desk](./teammates.md#argus-the-front-desk).

### Proposals in the thread

When a teammate in a Slack thread proposes work, the proposal appears in the
thread as a card: what it wants to do, the project it picked, **Start**, a
project menu to pick another one, and **Dismiss**. The card is shown only to
whoever started the thread ("Only visible to you"): it is theirs to decide. **Start** starts the session exactly as the inbox's Start does,
and the card changes to say who started it and where, with links.

The thread stays with the teammate: it is told the session started and posts
a link to it, and when the session finishes a turn, stops or crashes it tells
the thread how it went. Replies in the thread keep going to the teammate,
which can check on the session or steer it.

### Which project

When a message goes to a project session:

- **Channels**: map a channel to a project and every mention there starts in
  that project.
- **Default project**: used for direct messages and for channels with no
  project of their own.
- With neither (or when only one project is in Argus, it's used directly),
  the bot asks which project to work in, with a button per project, shown
  only to whoever asked.

When a teammate answers instead, the channel's project and the default
project are passed to it as hints ("this channel usually means project X"),
and it still asks before starting anything.

One Slack thread is one Argus session with its own worktree and agent.
Argus remembers which thread belongs to which session in
`~/.argus/slack-threads-<workspace ID>.json`, so a reply in the thread reaches the same
session even after Argus restarted: it resumes the conversation where it
left off.

### In the thread

- Argus answers each message with **one reply**. While the agent works, the
  thread shows what it's doing under the last message, the way Slack's AI
  apps do: "Argus is reading files", "is running tests", or for a teammate
  "is asking CI Fixer". It changes with the work, not with every step, and
  goes away when the reply, a question or a permission prompt is posted.
- In a thread that's just you and Argus, it follows your replies without a
  mention. Once anyone else posts there, or when Argus was mentioned into a
  discussion already under way, it's a conversation between people: Argus
  answers only when mentioned, yours included. A reply that tags someone
  else is for them, and Argus leaves it alone.
- People tagged in a message reach the agent by their display name.
- **Mention Argus in an ongoing thread** and it reads the discussion so far
  (up to the last 50 messages) along with your message, so "make it so" or a
  bare mention works. Names come through, Slack formatting doesn't.
- **Mention Argus again later** and it catches up on everything said since
  its last turn, by anyone, so "update the spec with what we just discussed"
  works. Images posted in those messages go along too. What someone not
  allowed to use Argus says is read as context, never as a request.
- **Leave thread** on a reply in a channel takes Argus out of the thread:
  replies there stop reaching the agent, so people can keep talking. Mention
  Argus again to bring it back; it catches up on what was said since it left.
  The session stays, with its Delete session button.
- The **reply** is posted as Slack formatting converted from the agent's
  Markdown. A long reply is cut at a paragraph with a link to the rest in
  Argus. Under it, a line links to the session (`argus://` for the Mac and
  iPhone apps, and the web client's address when remote access is on). A
  turn that fails or is stopped before answering gets one short reply saying
  so, with the same links.
- The thread status needs only `chat:write`. A workspace where Slack refuses
  it gets a status reaction on the message that asked instead: :eyes: once
  it's picked up, :hourglass_flowing_sand: while the agent works,
  :raised_hand: while it waits for you, then :white_check_mark:, :x: or
  :black_square_for_stop:. Reactions need the `reactions:write` scope; a
  Slack app created before Argus asked for it shows a **Working on it**
  message edited as the agent works instead, and Settings asks you to update
  the app: open it on api.slack.com, paste the current manifest (**Copy
  manifest** in Settings) under **App Manifest**, and reinstall it to the
  workspace.
- **Permission prompts** come with **Approve** and **Deny** buttons, shown
  only to whoever asked ("Only visible to you"), so they don't fill the thread
  or anyone's mentions. They answer the same prompt the Mac and the phone show.
  Slack can't clear a prompt only you see, so one you answered in Argus stays
  until you click it, and then says it was already answered. A question or
  plan from the agent links back to Argus, where it can be answered properly.
- **Images** attached to a message are passed to the agent. Other files are
  named in the prompt but not passed on.
- Agents replying into Slack are told so, and asked to keep replies short,
  use bullet lists rather than tables or headings, and avoid wide code blocks.
- Once a project session's turn is over, its reply has a **Delete session**
  button for allowed members. Slack asks you to confirm
  first, and says so when the worktree has uncommitted changes (which are
  lost) or commits that aren't merged yet (the branch is kept, so they
  stay). It removes the session's worktree only, never your project's own
  checkout, and the reply keeps its words but says who deleted the session. A later reply in
  the thread starts a new session.

### Talking to a teammate

Start a message with a [teammate](./teammates.md)'s handle, `@` included —
`@Argus @ci-fixer why is main red?` — and the thread becomes a conversation with that teammate instead of a project session. It
answers in the thread under its own name, with its soul and memory, and
replies in the thread keep talking to it. The same people who may drive Argus
from Slack may talk to teammates; nobody else gets an answer. **Let teammates
act on their own** off in Settings turns this off, and a handle that names no
teammate is an ordinary request. Only a leading `@handle` counts: `@Argus
reviewer said the build is flaky` is an ordinary request, not a message to
`@reviewer`.

### On iPhone and Android

With control, the computer's page in the phones' Settings opens **Slack**:
each connected workspace with its owner and channel projects, who answers
messages without a handle, a **Disconnect** for each, and a form to connect another workspace's bot with
its two tokens (copy the manifest and open Slack's app page from there). The
tokens go over the encrypted channel to the computer's secure storage and
never come back to the phone. The phone that connected a bot shows the code
to claim it with. Who may use a workspace (allowed members, channel
projects, resetting the owner) is chosen only on the Mac: that list decides
who can run agents on your computer, just like granting Control.

## On iPhone and the Mac app

On a paired iPhone or Android phone with control, **New agent** has an
issue button when the computer has Linear connected or the project is on
GitHub. Search or pick from your open issues, select one or several, and
**Start N agents**: each issue gets its own worktree on a branch named
after it and an agent that starts from the
issue, with anything you typed after it. A session started from an issue
shows the issue and its Figma frames at the top of its section, and the
agent screen has the same references under its paperclip button; tap the
issue to read it in the app, or a frame to open it in the design viewer.
The inbox also links to **Linear issues**: your Assigned, Created or
Subscribed issues in a section per status, with the same cards as the
desktop. Tap one to read it as Linear lays it out: its properties, labels,
description, sub-issues, related issues, resources and an activity timeline
of changes and comment threads with their reactions; with control you can
also change its status and priority, comment, reply in a thread, and
**Start agent** or **Open session**. Figma links in an issue
open in the design viewer instead of the browser. The iPhone's issue list
and the Mac app's Issues screen have the desktop's **Filter** row too, with
the same fields and remembered per tab. The Mac app plays screen recordings and shows
images from Linear inline in an issue, like the desktop; the iPhone keeps
them as links, since the files stay on the computer. An issue's status and
priority open a searchable menu of their values, like Linear's; in the Mac app
**S** and **P** open them, number keys pick a value, and resting on a property
shows how long the issue spent in each status or who last changed it.

The design viewer shows the frame to pinch and pan, its layers with their
size, text, font and fill, the designers' comments, and the file's pages and
frames to move between, with **Open in Figma**. Opened from a session, it
says when the design has changed since the session started, and **Compare
with Simulator** diffs the frame against one of the computer's running
simulators or emulators: the share of pixels that differ, and the design,
the screen and the differences one at a time.

The computer's page in the iPhone and Android apps' settings lists Linear,
Figma and Slack, each opening its own screen. With control, connect Linear or
Figma with a personal API key, reconnect it with a new one, or disconnect
it; the web client's computer settings do the same for Linear and Figma.
The key is checked with the service, then kept in the computer's secure
storage and never sent back. Browser sign-in answers on the computer's
loopback address, which a phone's browser can't reach, and neither service
offers a device-code sign-in, so it stays in Argus on the computer. Filing
bugs from the simulator is desktop-only.

The Mac app has the same flow in **New Session**: **Add Issue** (or **Add
Linear Issue** / **Add GitHub Issue** when the project has just one source)
picks the issues, and **Start N Agents** creates a session per issue. The
session's context card lists its issue, which opens on the Issues screen,
and each of its Figma frames, which open in the design viewer; each row's
menu also opens it in Linear or Figma. The viewer is the same as on the
phone, with the layers, comments and pages beside the frame, and compares
against the simulator or emulator picked for the session in the runtime
panel. Figma links in an issue open there too. With Linear
connected, the sidebar has the same **Issues** board as the desktop, with
the same scopes and a Board/List switch it remembers; clicking a card opens
the issue as a full page, laid out like the phone's with its properties
beside it, with copy link, ID and branch buttons and previous/next through
the board or list. **Settings → Integrations** connects
Linear and Figma with a key, reconnects or disconnects them, and holds the
two Linear options above.
