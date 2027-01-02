# argus

## 0.104.0

### Minor Changes

- 4267241: Agents can show an image from their worktree or scratchpad right in their reply: a line with only `![alt](/path/to/image.png)` draws the image, and clicking it opens the image viewer. Web images in a reply stay links and are never loaded.

### Patch Changes

- 9bdd14e: Files an agent saves in its scratchpad, such as screenshots and frame sheets, now open from the chat's links on your phone.

## 0.103.0

### Minor Changes

- 07631da: A parent agent's chat marks each callback from its child agents with an "Argus · Child agents" badge.
- 4851edf: Code you write with backticks in the message box now looks like code as you type: `inline` code turns monospaced, and fenced blocks get their own box with syntax colours when you name the language, with the backticks dimmed.
- df3290d: Every file you drop, paste or attach in the message box becomes a chip instead of text, and videos show their first frame and length; click one to play it. The web app can now attach any file, not just images.
- 7701b7a: Update the bundled conductor CLI to v0.37.0. Agents and terminals now always use the active conductor through `~/.argus/conductor/current`, a pin older than the bundled version is dropped, and old installs are cleaned up.
- a8572bb: Build your own widgets with the Assistant, from a template or a sentence, and manage them under Widgets. On Android, place any of them on your Home Screen with the new Argus Custom widget.
- a8572bb: Build your own widgets with the Assistant, from a template or a sentence, and manage them in Settings › Widgets on the Mac or under More on the iPhone. On the iPhone, place any of them on your Home Screen with the new Argus Custom widget.
- a8572bb: The Assistant builds custom widgets from a sentence: open PRs, CI on main, a release countdown, this week's agent spend. Your computer refreshes them, and a script only runs once you approve it in the chat.
- 289dcbe: Export a chat as a Markdown or JSON file from its tab menu, the command palette or chat history, to attach it to a PR or hand it to someone. On the phones, Share chat sends it as a Markdown file.
- 9328b2b: Agents that start other agents can ask to be called back: each time a child stops, finishes, needs an answer or fails, its parent gets a short note in its chat instead of waiting on it.
- 838d056: A secret request can be answered with feedback instead, so you can tell the agent what it got wrong and let it ask again.
- a224a4d: Mention a teammate with its `@handle` in a session or the Assistant and the agent asks that teammate and uses its answer, instead of looking for a file by that name.
- 3226e4b: In the front desk's conversation, a message that starts with a teammate's `@handle` goes straight to that teammate and opens its conversation, and the front desk notes where it went with a line that opens the conversation at your message.
- 3edc346: Typing `@` in a chat now lists your teammates above files, and a teammate you mention shows as a pill that opens its page. When an agent asks a teammate, the chat shows "Asked @handle" with a link to that conversation. The front desk's "Sent to @handle" line opens the teammate's conversation at your message, and a deleted teammate's handle stays plain text.
- 0a3daac: Typing `@` in a chat now lists your teammates above files, and a teammate you mention shows as a pill that opens its page. When an agent asks a teammate, the chat shows "Asked @handle" with a link to that conversation. The front desk's "Sent to @handle" line opens the teammate's conversation at your message, and a deleted teammate's handle stays plain text.
- abe08c6: In the web app, typing `@` in a chat lists your teammates above files, a teammate you mention shows as a pill that opens its page, and an agent asking a teammate shows "Asked @handle" with a link to that conversation. The front desk's "Sent to @handle" line opens the teammate's conversation at your message, and a deleted teammate's handle stays plain text.

### Patch Changes

- d7746a7: Long chats keep saving: saved chats are stored in parts with their screenshots kept separately, so a chat of any length no longer stops saving.
- d7746a7: A chat that fails to save is reported and saved again until it goes through, instead of failing silently.
- 4010028: Images in a chat load as they scroll into view and are kept on the device, so long chats with many screenshots open quickly. An image that can't be loaded shows a Retry button instead of spinning forever.
- 4010028: Chat images load as you scroll to them and stay cached, so long chats with many screenshots open quickly. An image that fails to load shows a Retry button instead of spinning forever.
- 4010028: Chats with hundreds of screenshots open again: the computer keeps each image once on disk and sends it only when an app asks for it, instead of holding every image in memory.
- 4010028: In the web app, long chats with many screenshots open quickly: each image loads when you scroll to it, shows its frame while it loads, is kept in the browser for next time, and offers Retry if it couldn't load.
- fae8f67: The iPhone app's usage statistics, for those who chose to share them, now reach us: release builds were missing the analytics key, so nothing was sent.
- df3290d: Opening a video in the image viewer no longer quits Argus.
- 6319f7a: Agent messages show nested bullet lists indented under their parent, and a table under a list item shows as a table instead of raw text.
- 525a363: Read-only automation runs can now read and search with claude.ai connectors such as Slack, and their report says when a connector they need is not connected.
- 4bbaf4b: Numbered lists from 10 onwards show every item's text in the transcript again.

## 0.102.0

### Minor Changes

- 495bf3e: Agents can now set up their project's settings, like run commands and setup steps, with Undo in the chat. A new project from a blueprint ends with settings that fit it.

### Patch Changes

- e2da838: A device added to your account by another device can no longer get more access than the device that added it.
- e2da838: Only a phone with control access can start adding a computer to your account; huddle guests never can.
- d8841cd: A chat started by a blueprint, an automation or triage no longer names every sender: names only show once someone else joins the conversation.
- e2da838: On networks that hand out 100.64.x.x addresses, devices on the same network are no longer mistaken for your tailnet, so the plain-http web client and MCP stay off for them unless you turn them on.
- e2da838: Checking where a repository would be cloned now needs control access, so a view-only device can't probe which folders exist on your computer.
- e2da838: A malformed web address sent to your computer's remote access port is now refused instead of stopping Argus.
- e2da838: Connection attempts that haven't proven they're a paired device can no longer use up the connections your phones and browsers need.
- e2da838: Your computer now accepts browser connections from the hosted web client at argus.houwert.dev only, instead of from houwert.dev.
- e2da838: Huddle guests can no longer browse your other projects' folders when @-mentioning a file, or switch the Claude account an agent uses.
- e2da838: Removing a huddle guest, turning them away or ending the huddle now cuts off every connection they opened, not just the latest one.
- d4adb8f: A mouse's back and forward buttons now step through your screens when a mouse utility like Logi Options+ sends them as swipes, and on Windows and Linux.
- e2da838: The web client your computer serves on its network now sends the same content security policy as the hosted one, and can't be framed by another site.
- e2da838: Pairing codes Argus writes to disk are now always readable by your user only, even over a file left behind by an earlier run.
- e2da838: Removing a computer from your phone now rotates the phone's notification keys, so that computer can no longer send it notifications.
- e2da838: Your computer now rejects malformed repository names sent by a connected device before they reach the GitHub CLI.
- e2da838: Phones and browsers connected to your computer can now only open pull requests and CI runs in repositories of your projects.
- e2da838: A recorded connection attempt replayed against your computer no longer shows up as that device connecting.
- e2da838: Argus's settings file, which can hold a Cloudflare tunnel token, is now readable only by your user, and a token tunnel no longer updates cloudflared on its own.
- 2e5f196: A chat stopped by a signed-out Claude account now picks up where it left off once that account signs in again.
- e2da838: The web client now stores its pairing key encrypted in the browser instead of in plain text, and upgrades a key saved by an earlier version the next time it opens.
- e2da838: Browser notifications are now only sent to public https push services, never to an address on your computer's own network.

## 0.101.0

### Minor Changes

- ed26c82: The Assistant can review your blueprints and keep them up to date: it checks how far each reference project has moved on, edits a blueprint or rewrites its instructions from the references, all with Undo, and can start a project from one once you say yes.
- 6822f39: A pull request's Checks cell unfolds its checks in place, grouped as GitHub groups them, and picking a GitHub Actions check opens its run inside the pull request on that job.

### Patch Changes

- 7b84ead: A `#5` in an agent's reply only becomes a pull request link when that pull request exists and the number isn't a list item, and a pull request that can't be found says so instead of showing a raw error.
- cdf5d12: The simple chat (as Proteus shows it) keeps every update the agent writes while it works, instead of only its first and last words.

## 0.100.0

### Minor Changes

- 4319f24: A pull request blocked by checks or reviews offers Bypass rules and merge when GitHub lets you skip its branch protection.

### Patch Changes

- f76ec99: Tapping a card or link in a chat opens it on top of the chat, so Back returns to the agent you were on.
- 2480d1d: Links an agent writes to a GitHub Actions run, pull request or Linear issue now show as pills with live cards, not plain links.
- d9dec36: Pull request cards in chat show the pull request's current state instead of what it was when the app first read it, such as Draft after it was marked ready for review.
- 22b47e7: Pull request states use GitHub's colours everywhere: open is green, draft grey, merged purple and closed red.
- 6ff8d7d: A pull request's screen has Open on GitHub (or GitLab) in its top bar, so you can jump to it in the browser.

## 0.99.0

### Minor Changes

- 71dad54: The assistant can manage a teammate's or automation's memories, extend a follow, hire a teammate from the gallery, and accept or decline changes someone else asked a teammate to make.
- 529b5b3: In a browser, Alt+A opens the Argus Assistant, and Home's ask bar reads like the Mac's.
- 1cb62dc: Argus for Windows and Linux gets the Argus Assistant: ask from the bar at the top of Home, press Alt+A, or pick Help → Argus Assistant to chat with it full window.
- 71dad54: Following something new offers Catch up: one run that looks back at what was already said there, from the follow's line in a conversation or the Following menu.

### Patch Changes

- 8feca14: The assistant can follow and stop following Slack threads, channels, pull requests and Linear items for your automations and teammates.
- a3a020e: The assistant's empty chat greets you the same way everywhere, with its title and a few example questions to ask.
- bfaf9b7: The assistant's empty chat on iPhone and iPad no longer shows "Nothing yet" on top of its greeting.
- 6cb6508: When you ask the assistant to take you to a screen, only the device you asked from moves, even with two phones paired to one computer.
- c197fae: On an iPhone or iPad paired to watch only, Home no longer shows the assistant's ask bar, and the assistant says it needs control instead of spinning.
- a5db221: When the assistant can't open, it says why and offers Try again instead of spinning forever.
- 71dad54: A followed Slack thread's title shows its emoji instead of codes like `:thread:`.
- 72943a2: Cards under an agent's message sit a little further from its last line of text.
- b0f07b4: A run's report can now be selected, so you can copy part of it.
- ac6f409: A teammate's card in the teammates list previews the last message in its conversation, including its replies, instead of the first.

## 0.98.0

### Minor Changes

- 2be6966: Agents link the GitHub Actions runs they start, watch or report on, and a bare run URL in an agent's reply becomes a link to the run.
- 2be6966: A GitHub Actions run an agent links or watches shows as a live card in the chat, with its jobs and progress, and a pull request card lists its checks while they run or fail.
- ae19a67: An automation's Overview now says in one sentence what it does, shows whether it's working with a strip of its recent runs, and lists each run with what triggered it and how it ended. Its settings are grouped into five pages, and Save only appears when something changed.
- 8ab9879: Update the bundled conductor CLI to v0.36.0.
- 2be6966: A GitHub Actions run an agent links or watches shows as a live card in the chat, with its jobs and progress, and a pull request card lists its checks while they run or fail.
- 40fed7b: The teammate gallery has a Feedback Watcher, which follows feedback on what you ship and summarises it once a day, with fixes in the Inbox.
- 40fed7b: A signal automation's trigger shows what it follows, with Add, Extend and Stop following, the new Slack, GitHub and Linear events, and a once-a-day run at a set time. A teammate's changes to itself show as one line with Undo in its conversation.
- 40fed7b: A signal trigger's settings now list what it follows, with Add, Extend and Stop following, offer the events from followed Slack threads, pull requests and Linear items, and can run once a day at a set time. A teammate's changes to itself show as one line in its conversation, with Undo.
- 40fed7b: In the web client, a signal automation lists what it follows, with Add for a pasted link and Extend or Stop following on each item, picks Following's events by source, and can run once a day at a set time. A teammate's changes to itself show as one line with Undo.
- 53076c4: Asking Argus in Slack to keep an eye on a thread, pull request or Linear issue now passes the request to the teammate already following related items, which follows it and confirms in the thread. When it can't tell which teammate, you pick one from a message only you see.
- 2be6966: A GitHub Actions run an agent links or watches now shows as a live card in the chat, with its jobs, progress and time, and opens in the session's Actions screen. A pull request card lists its checks live while they're pending or failing.
- 2be6966: A GitHub Actions run an agent links or watches now shows as a live card in the chat, with its jobs, progress and time, and opens in the session's Actions view. A pull request card lists its checks live while they're pending or failing.
- e9340b8: An automation can now hand you a command to run yourself, such as deleting a simulator or pruning a package store: its proposal shows the command and a button that copies it.
- 1ac6fad: An unsent message now follows you between devices: start it on the Mac, add photos from your phone, and send it from either. Sending clears it everywhere.
- 40fed7b: Signal triggers can follow a Slack thread or channel, a pull request, or a Linear issue or project, and run on new replies, comments and issues there. They can also run once a day at a set time, and a run started by something they follow keeps its work inside Argus.
- 40fed7b: Teammates follow the threads, pull requests and issues you send them, and edit their own duties and soul when you ask, each change with Undo. Requests from anyone else wait for your yes.
- 52cd1f8: The Teammates page shows each teammate as a card with what it is doing, what it last said and when its next duty runs, under a strip of who is working, new reports and the next duty, followed by your background automations.
- 2be6966: In the web app, a GitHub Actions run an agent links or watches shows as a live card with its jobs and progress, and a pull request card lists its pending or failing checks.

### Patch Changes

- a3586e2: Expanded job and check rows on an Actions run or pull request card fold back with Show fewer, tapping a pull request card with running or failing checks opens its Checks tab, and a pairing that can't read Actions shows only the link.
- a3586e2: In the web app, an Actions run card's expanded jobs fold again with Show fewer.
- a3586e2: Expanded job and check rows on an Actions run or pull request card fold back with Show fewer, and tapping a pull request card with running or failing checks opens its Checks tab.
- a1d4db8: Opening the assistant no longer crashes when its chat has images, and tapping an image there opens it full screen.
- a3586e2: Actions run cards stay in sight under a folded turn and show only the link when this device can't read Actions. A pull request card with pending or failing checks opens scrolled to its checks, and a run link opens in this chat's session.
- a3586e2: Actions run cards stop refreshing while their window is minimised or hidden, stay in sight under a folded turn, and show only the link for a device that can't read Actions. A pull request card with pending or failing checks opens on its Checks tab.
- abd9dbf: A pull request an agent names as `repo#123`, without its owner, now becomes a link with a live card when the repo belongs to one of your projects.
- 3708a20: The day label pinned to the top of a chat now shows only while you scroll and fades out two seconds after you stop.
- 52cd1f8: Teammate previews show plain text instead of raw Markdown, and teammates at work list first.
- a3586e2: In the web app, an Actions run card that hits GitHub's rate limit says so and keeps retrying instead of loading forever, and a device whose access can't read Actions shows just the link.
- a3586e2: In the web app, a pull request's tab is part of its link, so Back returns to the previous tab, and a pull request card with pending or failing checks opens on the Checks tab.

## 0.97.0

### Minor Changes

- 445bcea: Agents and automations can start a cross-project session spanning several repositories, or link another repository to their session mid-run, instead of opening a separate session per repo.
- 646f008: See a session's GitHub Actions runs from its details: filter them, follow a run's jobs and steps live, read job logs, annotations and workflow files, download artifacts, and rerun, cancel or start a workflow with your own inputs.
- a96c66f: An issue mentioned in a pull request's description or comments shows as a pill with its title and whether it is open or closed, and opens on GitHub or GitLab in the browser.
- 646f008: The git panel has an Actions view next to Pull requests: the repository's GitHub Actions runs with their jobs, steps, annotations, logs and workflow files, artifacts to save, and rerun, cancel or start a workflow with your own inputs.
- aa2670d: Edit a pull request's description from its Overview: Edit opens it in a Write / Preview editor, and Save replaces it on GitHub or GitLab after asking first.
- a96c66f: A GitLab merge request's `!123` references to other merge requests show as pills that open them in Argus.
- 36c9f62: Tap or click an attached image to edit it before it goes to the agent: rotate and crop it, black out what the agent shouldn't see, and mark spots with numbered pins, boxes and arrows, each with a note, or draw freehand.
- ff97b6d: Edit an attached image before you send it: rotate and crop it, black out what the agent shouldn't see, draw freehand, and add numbered pins, boxes and arrows with a note each. Click or tap the image's thumbnail to open the editor; on iPhone, pinch to zoom.
- 646f008: See a session's GitHub Actions runs from its details: filter by status, branch or workflow, follow a run's jobs and steps live, read a job's log and its workflow file, download artifacts, rerun or cancel a run, and start a workflow by hand with its inputs.
- 57164d2: On iPad, the image editor opens as a sheet with the mark list beside the image, and supports keyboard shortcuts and the pointer. Pinch to zoom still works.
- aa2670d: On an iPad 900 points wide or more, a pull request's Overview shows its details in a sidebar beside the conversation.
- a96c66f: An issue mentioned in a pull request shows as a pill with its title and whether it's open or closed, and opens on GitHub or GitLab when tapped.
- efe2db8: In the browser, a GitHub or GitLab issue in a pull request shows as a pill with its open or closed state and opens on the code host; GitLab's `!123` shows as a merge request pill.
- 646f008: The git panel gains an Actions tab: your repository's GitHub Actions runs with their jobs, logs, annotations, graph and workflow file, artifacts to save, and rerun, cancel or run a workflow by hand.
- aa2670d: Edit a pull request's description from its Overview, with a preview and a confirmation before it's saved on GitHub or GitLab.
- 198335e: In the browser, edit a pull request's description with Write and Preview, saved after a confirmation naming GitHub or GitLab.
- 198335e: In the browser, a pull request's guide takes comments on its lines, answers questions about each stop and posts your review; Branch offers Check out in a session, `#123` pills show their state, and the merge box stacks on narrow screens.
- aa2670d: A pull request's Guide tab shows its review guide right there: the overview, each stop with its notes and diffs, and Ask.
- 0e94895: A pull request now opens on an Overview: a merge box that says whether it can merge and what to do next, the full description with reactions, comments with an All, Unresolved and Mine filter, commits on the timeline, a New marker since your last look, and reviewers, linked issues and the stack beside it.
- 0e94895: A pull request now opens on an Overview: a merge box that says whether it can merge and what to do next, the full description with reactions, comments with an All, Unresolved and Mine filter, commits on the timeline, a New marker since your last look, and reviewers, linked issues and the stack beside it.
- 0e94895: A pull request now opens on an Overview: a merge box that says whether it can merge and what to do next, the full description with reactions, comments with an All, Unresolved and Mine filter, commits on the timeline, a New marker since your last look, and reviewers, linked issues and the stack beside it.
- 752800c: In the web client, a pull request now opens on an Overview: a merge box that says whether it can merge and what to do next, the full description with reactions, comments with an All, Unresolved and Mine filter, commits on the timeline, a New marker since your last look, and reviewers, linked issues and the stack beside it. Its review guide, commits, checks and files each have a tab.
- 6a8cb85: In the web client, click an attached image to edit it before sending: rotate and crop it, black out what the agent shouldn't see, and mark it up with numbered pins, boxes and arrows with notes, or draw freehand.

### Patch Changes

- a96c66f: Links to sessions, pull requests and issues in chat and pull request text show as outlined, rounded pills.
- a96c66f: A pull request's merge box shows its status icon on a tinted circle.
- a96c66f: The add-reaction button on a pull request now comes first in its row, as on iPhone.
- a96c66f: Pills in a pull request's description and comments draw their outline, and an issue's open or closed icon sits level with its title.
- 493c6cd: Opening the Argus Assistant in the main window now closes its floating panel.
- aa2670d: A GitLab merge request's description and comments now say who last edited them and when.
- aa2670d: On GitLab 17 and later, a merge request's reviewers show who requested changes and who reviewed, and the merge box says when changes are requested.
- e22b0a9: An agent that was killed or crashed mid-conversation now offers Resume instead of saying it stopped before its conversation started.
- fd76228: Message actions — reply, copy, edit and fork — are in the message's right-click menu instead of a bar that appears on hover.
- aa2670d: Posting a comment on a pull request asks first, naming GitHub or GitLab and the pull request.
- a96c66f: A pull request's title bar shows the repository's short name and number, picking its Guide tab can be undone with Back on Windows and Linux, and comment headers there are as compact as on the Mac.
- aa2670d: A link to a pull request's review guide opens the pull request on its Guide tab.
- a96c66f: Reactions on a pull request use the Mac's slimmer chips, and on Windows and Linux the add-reaction button leads the row without making it taller.
- aa2670d: The header strips on a pull request's description and comments are a light tint again instead of a heavy grey.
- c440d61: Automation and teammate pages no longer show a dark strip behind the toolbar beside their page list.
- 7e5a807: A teammate's chat no longer shows its greeting on top of the loading spinner.
- 445bcea: A teammate's job that leaves its runner, model, Claude account or guardrails at their defaults now follows the teammate's current settings on every run, so pinning a teammate to an account reaches jobs added before.
- a96c66f: Issue and pull request links in chat show their open, closed or merged icon in its colour.
- f83bb9d: Chats between you and an agent no longer repeat the agent's name above every reply; names show when guests or other agents join.

## 0.96.0

### Minor Changes

- 03f22ae: Pause a video linked in a chat reply, click Annotate Frame to pin or box what's wrong, and the frame goes to the agent with the video's name and the time you paused on.
- daba40d: When an agent calls an MCP tool that ships its own app, such as a diagram or a chart, the app now shows under the tool call in the chat. Turn it off in Settings.
- 8f8f4da: Transcripts show a divider for each day, with the day you're reading pinned to the top as you scroll. On the desktop, each run of messages starts with who sent it and when, and hovering a message shows its time.

### Patch Changes

- bb43866: Reopening the side panel right after closing it no longer closes it again.

## 0.95.0

### Minor Changes

- dc3184d: Agents now link the agents, sessions, pull requests, issues and proposals they mention, with a live card under the message.
- f44d555: Sessions that need you stay in their project in the sidebar as well as under Needs you, with a Projects divider below that section.

### Patch Changes

- 3f5aeec: Teammates now see the proposals and sessions in a duty report they tell you about, so they can name them instead of just counting them.
- 0a23242: A long plan waiting for approval now scrolls in place in the transcript, without opening it full screen.
- 2796cfc: Opening a scratch pad now clears it from Needs you instead of leaving it there.

## 0.94.0

### Minor Changes

- ba99070: Put folders inside folders in the sidebar, up to four levels deep. Create a folder inside another, drag or move folders and projects between them, and collapse each one on its own. Deleting a folder moves its projects and subfolders up a level.
- 569f223: Drag folders to sort them in the sidebar, the same way you sort projects. Every device attached to the computer sees the new order.

### Patch Changes

- b68cfae: Agents reading a Figma link to a page or section now get the frames on it to pick from, and failed Figma links say why: the node was deleted, the file isn't shared with you, the link is a FigJam board, or Figma is busy.
- 3579714: Keyboard settings show Reset All beside the search field instead of in an oversized band under the window title.
- 934d958: File writes and edits with very long lines now show their text instead of an empty card.
- c2881f8: Pending agent updates in the sidebar no longer push the window's content past its top and bottom edges.
- de25172: A session's stack drops layers whose pull request has merged, so it shrinks as you land it.
- 2a3da52: A session in a branch stack no longer shows as merged while layers above the merged one still have open pull requests; it shows the lowest open one instead.

## 0.93.0

### Minor Changes

- 87c119c: Claude accounts in Argus no longer share the login of the `claude` command line tool: sign in once in Settings → Accounts, and signing in or out there no longer affects Claude in your terminal.
- a5b9a79: Right-click a file or folder in the code editor's file tree to create, rename, duplicate, delete, cut, copy and paste files, copy their path, show them in Finder or your file manager, or open a terminal there. Renaming keeps open tabs and their unsaved edits.
- 0d85bcb: Paste files and folders copied in Finder, Explorer or your file manager into the code editor's file tree, and use Cmd/Ctrl+C, X and V there. A name that's already taken gets a copy name instead of being replaced.
- 53f59e2: The transcript marks where the model, effort or runner changed between turns.
- 5d946d5: Mute notifications for a session or a whole project from its menu. Banners, sounds and pushes stay quiet on every device, and the unread dot still shows.
- cad4475: Automation proposals can now ask to delete files and folders, such as stale build output. Pressing the button shows each path with its current size, and Argus refuses anything outside your home folder, personal or credential folders, whole checkouts, or anything changed in the last day.
- adb0aea: Reply to a specific message in a chat: pick Reply on it, and your message goes out with that message quoted, shown above your reply in the transcript.
- 865bc54: Switch a chat to another runner or model from the composer's picker and keep going in the same chat. A reply in progress finishes first, and your approval setting carries over.

### Patch Changes

- 0b6fd1e: An automation working on your pull request's branch no longer pushes to it unless "push to existing branches" is on, and never force-pushes it.
- d7398eb: Exported Figma assets and design comparison images no longer show up as uncommitted changes in a session.
- b8617f0: A failed git command's banner in the Git panel is a compact inline banner again instead of tinting the whole header.
- 59c03d8: Numbered lists in agent replies keep the numbers the agent wrote, so "point 4" still matches item 4 after a heading.
- 9df9106: The Sign in with Apple button dims while another sign-in is running.
- 1e7a307: Automation proposals about an existing pull request now continue in the session that has its branch, or on that branch, instead of stacking a new branch on top.
- 94f4aac: Picking another layer of a branch stack in a worktree session's context card switches to it again, and "Discard and Switch" now also clears untracked files, so they no longer block the switch.

## 0.92.2

### Patch Changes

- d2d0431: Signing in with GitHub or Apple on the Mac opens the page in your default browser, including Dia and Arc, and a sign-in waiting on the browser can be cancelled.

## 0.92.1

### Patch Changes

- 73e4ac6: A plan the agent wants to run by you always opens for review, instead of sometimes showing a plain permission prompt or going through without asking.

## 0.92.0

### Minor Changes

- b55db44: Pick a default Claude account per project in Project Settings. New sessions in that project run as it unless you choose another account, and the composer shows it as the project default.
- b55db44: Project settings now live in Argus instead of a file in your repo. A checked-in `.argus.json` is imported once and then left alone; share settings with Export and Import in Project Settings.

### Patch Changes

- 6043483: Paths to images, videos and PDFs in an agent's reply are links, so clicking one opens it.
- 28beb2c: In Slack, proposal cards and the "which project" question are shown only to the person who asked, so they no longer fill the thread for everyone.
- 5f49a1a: Mentioning Argus in a Slack thread it's already working in catches it up on everything said since its last turn, images included, instead of only your message.

## 0.91.0

### Minor Changes

- 2ac15d1: Drag projects to sort them in the sidebar, at the top level and inside folders. The order is kept on the computer, so every device sees it.
- 8b5af40: Argus recognizes the stack of branches a session's checkout belongs to and keeps the whole stack in that one session: agents see its layers and are pointed at it instead of making a new session for a layer. Turn this off per project with "One session per stack".

### Patch Changes

- e589a2a: Merge into the base branch becomes available again once the files blocking it are committed or discarded in the base checkout, without reopening the session.

## 0.90.0

### Minor Changes

- 0c6ae9c: Links to agents, sessions, automations, runs and teammates in chat now show as pills that open them, and the assistant links to what it made or started instead of switching screens on its own.

### Patch Changes

- 1985ad2: Recent Chats lists every chat a session ran, including those from other branches it had checked out, and a restart no longer cuts a long resumed chat's saved history down to its last few messages.
- 451fdf4: Tables in run reports and chats size their columns to their content and fill the available width, so a long comment column no longer wraps into a narrow strip, and cells line up at the top of each row.
- 009c2fd: Split diffs scroll sideways when a line doesn't fit its half, and a narrow changes panel shows the diff unified until it's wider again.

## 0.89.1

### Patch Changes

- bcb8057: Agents of the Argus assistant, teammates and automation runs show under their own name in the agents list instead of a random ID, and the phones' Home ask bar has a button that opens the assistant's ongoing chat without asking something new.
- 2884979: Fixes Argus quitting when the floating assistant window opens.

## 0.89.0

### Minor Changes

- 058900a: Projects show their app icon in more cases: Xcode's Icon Composer icons, app icons deep inside a monorepo, and an iOS app icon now wins over a stray Expo one. When Argus still picks the wrong icon or none, choose one under Project Settings → Icon.

### Patch Changes

- 8abd504: Argus keeps answering your follow-ups in its Slack thread without a mention, instead of going quiet after the first one.
- c025532: Slack permission prompts now show only to the person who asked, and Argus names people in its "approved by" and "started by" lines instead of mentioning them, so they no longer pile up in your Slack mentions.
- 704973d: A teammate's conversation no longer fails to open with "is already running" when Argus restarts while it's opened from two places at once.
- bc70a72: When you write to a teammate yourself, it now works in your default permission mode, so with Auto it no longer asks you to approve every command.

## 0.88.0

### Minor Changes

- 8c493e8: Argus now reclaims build output nobody owns any more, such as Xcode build data and simulators of removed worktrees, every six hours by default. Turn it off under Settings → Worktrees → Disk.
- 6cac886: Pause a session to free its disk space: its folder is removed once everything in it is pushed, while its chats, branch and pull request stay, and Resume checks it out again and runs setup. Sessions idle for a week, and archived ones, are paused on their own when nothing would be lost.
- e35affd: Mentioning Argus partway through a Slack thread now gives the agent the discussion so far. Replies in a channel get a Leave thread button that stops Argus answering every message there until you mention it again.
- d5e30ff: When you write to a teammate yourself, in Argus, from your phone or from your own Slack account, its autonomy level no longer holds it back: it can start and steer agents for you. Messages from anyone else still respect it.

### Patch Changes

- 127778c: Simulators your agents create for a session are now deleted with the session, instead of staying behind and taking up gigabytes each.
- 441e930: Argus no longer answers in a Slack thread where people are talking to each other unless it's mentioned, and it reads people tagged in a message by their name instead of an ID.
- 3649cb0: In a Slack thread, Argus now only answers replies from the person who asked it, and leaves everyone else's messages alone unless they mention Argus.

## 0.87.0

### Minor Changes

- c59ff4a: Argus now checks whether Claude Code, Codex and other installed agent CLIs are out of date, and updates them for you with the tool they were installed with. A card shows each update's progress, and you can dismiss a version, update everything at once, or have updates install automatically.
- 7cbc8a4: Rename an agent, copy its ID or close it right from the Agents screen: right-click a row on the desktop, or long-press it on your phone.
- ae03511: The Argus Assistant now manages your automations and teammates: ask it to list, create, edit, pause, run, delete or move them to a teammate. Each change shows as a card with Undo, and it asks before deleting or moving anything.
- dec766d: Automations and teammates now act at each project's own autonomy level, every merge checks CI first, and their sessions push only their own branch unless you turn on the new "push to existing branches" guardrail, which lets them fix a contributor's pull request.
- b7a431c: Clicking an image or video a message links to, like an `@` mention of a screenshot or screen recording, now opens it in the image viewer instead of another app.
- 9e1a75e: A teammate's replies in a Slack thread show in that thread in Argus, marked as sent to Slack, and can be edited or deleted there, which changes them in Slack too.
- 191fa9b: Give a sidebar folder a colour and an icon, and pick a project's badge colour, from their menus. Every device attached to the computer shows the same look.
- 1129257: Start agents from GitHub issues: in a project on GitHub, the issue picker searches its open issues (yours by default) or takes a pasted issue link, and each picked issue gets its own worktree and agent with the issue's text, comments and screenshots. Its pull request closes the issue when it merges.
- 74b5795: Choose whether new agents started from a project's home run in the current checkout or a new worktree, in Settings → Agents for every project or in a project's settings for just that one.
- f4da878: The Usage button's session limits can now be pinned to the bottom of the sidebar, with a pace marker on each bar, from its right-click menu or Settings.
- 2e07cb2: Projects show their own app icon or favicon in the sidebar and on the home screen when Argus can find one, and keep their initials otherwise.
- 3879b25: Reopen any Artifact a chat published from the side panel's + menu or the session details, without scrolling back to its card.
- a13fe95: In Slack, Argus now shows what the agent is doing as a live status under the thread, like "Argus is running tests", instead of emoji reactions on your message.
- e358f26: The composer's runner, model and effort pickers are now one pill showing the runner's icon and the model, like "Opus 5.5". It opens a picker where you can search every agent and model, switch runners with icon tabs, and set the effort.

### Patch Changes

- 0c5ae7d: A message sent while an agent or the Assistant is still starting now shows above its reply instead of below it.
- 63fbe1b: An agent that stops on its own now says why in its tab (out of disk space, crashed, killed, usage limit) and resumes in place with one click, or by sending a message. One that can't be resumed offers to start a new agent instead.
- aec892d: Slack shows an agent's progress as a reaction on your message and answers with a single reply that carries the session's links. Update the Slack app from its manifest to get the reactions; until then the status message stays.
- 7dfcc5b: An agent that failed more than an hour ago no longer stays pinned above your other agents; it sorts by its last activity instead.
- 10ae862: A message sent while an agent is still writing its reply now shows below that reply instead of above it.
- 9e1a75e: Slack and Linear questions to a teammate now show up in its conversation, each with its replies one click away beside it, and threads with new replies are marked unread.

## 0.86.1

### Patch Changes

- 3691460: A failed clone explains the cause git gave first instead of a generic "Could not read from remote repository."
- 3691460: A formatter that times out is stopped along with anything it started, instead of leaving a background process behind.
- 994a6b2: The web app now loads when a host serves it over plain HTTP on a local network address, instead of stopping with an error.
- 3691460: A custom agent runner or tool configured with a full path to its program is found on Windows instead of showing as not installed.
- 3691460: Code search and symbol results on Windows name files with forward slashes, so opening a result goes to the right file.
- 3691460: Deleting a session on Windows waits for its language servers to exit, so the worktree folder can be removed.
- 3691460: Forking a session on Windows carries over the uncommitted edits made before the fork point, as it does on the Mac.
- 3691460: On Windows, a blueprint's related projects are saved with forward slashes so the project settings work for teammates on any OS, and artifact search and skill install messages name files the same way.
- 3691460: Moving worktrees to another folder on Windows no longer fails for checkouts with submodules.
- 3691460: Closing a terminal on Windows right after opening it no longer crashes the background service.

## 0.86.0

### Minor Changes

- 14e9ddf: Group projects in the sidebar with folders: create, rename and delete them, and move projects in and out by dragging or with Move to Folder. Every device attached to the computer sees the same folders.

### Patch Changes

- f74c77f: The computer picker only offers computers running this app, so another app's computers on a shared account no longer show up there.
- 450b178: Pinned chats keep their title through an app restart instead of coming back as "Untitled conversation".
- 7f4cc0b: A new PR Reviewer teammate links the pull request it reviewed.
- c1dcd4a: Chats no longer lose your sent messages after a restart that follows a crash of the background agent process.

## 0.85.1

### Patch Changes

- 375ad5e: Opening the Argus assistant for the first time no longer shows a "Couldn't start claude" error.
- c72060a: The Argus assistant keeps running through an app restart, finishing a reply it was in the middle of instead of being stopped.
- fbb8ace: A push the remote rejects because it has newer changes now offers Pull Then Push again, instead of only Copy Details.

## 0.85.0

### Minor Changes

- 3ec1afb: Your account now shows which app each computer and device is, like "Argus on Douwe's iPhone" or "Proteus runner on Douwe's MacBook", in approval prompts and the account's device lists.
- 3ec1afb: Remove or rename any computer on your account, including servers and runners, from the Mac, your phone, the web app or a host's terminal. A computer that was approved but never finished linking now says so instead of just showing offline.
- 1f8387c: Add agents from the ACP Registry as runners: browse Amp, Cline, Devin, Junie, Pi and dozens more with their license and source, then add, update or remove them from Settings on the Mac or from Accounts on your phone. Each shows its own logo from the registry. Each agent shows its own logo.
- d3cfa0d: Device hosts now carry Android too: emulators and phones on another Mac or a Linux machine with the Android SDK show up next to your own, boot, stream and take touch and typing, and agents drive them with conductor. Test connection says whether a host can run iOS simulators, Android or both.
- 09266fa: Pair an Android phone over Wi-Fi from the Devices screen with Pair Android Phone: pick it from the network or type its address and pairing code, and it streams like a phone on a cable. Disconnect drops it again.
- 9a9e582: Click an image attached to a message to annotate it: drop numbered pins or draw boxes and add a note to each. The agent gets the marked-up image and your notes as a numbered list.
- c172c6f: Meet the Argus Assistant: ask it from Home, or with ⌃⌘A on the Mac, to change a setting, explain a feature or take you to a screen. Every change it makes shows with an Undo button.
- 94716b2: Artifacts open signed in to claude.ai as the Claude account of the agent that made them, so switching accounts no longer means signing in again.
- d54b87f: Sessions can run on GitHub Copilot CLI, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- d7caeed: Sessions can run on DeepSeek Harness, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 70db15e: The runtime panel's browser shows the session's page live: click, scroll and type into it, go back, forward and reload, pick a desktop, tablet or phone viewport, and open DevTools in a window of its own.
- 70db15e: Edit files in the code panel and save with Ctrl+S. Argus warns before overwriting a file someone else changed, and before closing a tab with unsaved edits.
- 70db15e: The code panel shows language server errors and warnings in the editor and a problems list, explains the symbol under the pointer, and jumps to a definition with Ctrl+click or F12.
- 70db15e: The code panel browses a session's files as a tree, opens them in tabs with syntax highlighting, and jumps to any file with Ctrl+P. The runtime panel's Files tab shows the same tree beside the agent.
- 70db15e: The composer on Windows and Linux has the full set of controls: pick the model, effort and permission mode, link projects, ask a side question, and attach files from the open dialog, by dropping them on the composer, or by pasting an image.
- d3cfa0d: Add, test and remove device hosts in Settings → Device Hosts, then stream and drive the Android emulators and phones on another Mac or a Linux machine from Windows and Linux.
- 70db15e: Live device screens decode on the computer, so emulators and phones stream as smoothly as on the Mac.
- 70db15e: Android emulators and phones stream in the runtime panel and the Devices screen with touch, typing, hardware buttons and device tools, and screenshots save to Pictures. iOS simulators appear when a Mac device host is paired. Runtimes lists every session's run commands to start, stop or open on localhost.
- 70db15e: Resolve merge, rebase and cherry-pick conflicts in the git panel: answer each conflict with ours, theirs or both, mark the file resolved, then continue or abort.
- 70db15e: The runtime panel's Diff tab shows a session's uncommitted changes beside its agent, with a link into the git panel.
- 70db15e: The git panel's History shows every branch as a commit graph with branch and tag labels. Pick a commit to see its message and changes.
- 70db15e: The git panel lists the repository's pull requests that need you; open one to see its checks, conversation and changed files, comment on it or merge it. A session's own pull request also opens in the runtime panel.
- 70db15e: The git panel lists branches, remote branches and tags; pick one to see its history, or right-click to check it out, branch from it or delete it. Create branches and tags from the sidebar or any commit.
- 70db15e: The git panel shows a session's staged and unstaged changes with their diffs. Stage, unstage or discard whole files, hunks or just the lines you pick, then commit or amend.
- 70db15e: Start a huddle from a session's toolbar on Windows and Linux: share the agent's chat through a link, let teammates in, chat with them, and stop it when you're done.
- 70db15e: The first launch on Windows and Linux checks what Argus needs (Git for Windows, Node.js, Claude Code and its sign-in) with a fix or an install link for each, then adds your first project from a folder, a repository URL or a blueprint.
- 70db15e: Press Ctrl+K on Windows and Linux to find any command, screen, project or session, and use the File, View and Go menus' shortcuts for a new session, settings, the side panel, back and forward.
- 70db15e: PDFs open in the file viewer page by page, and files too large to show whole open read-only a page at a time.
- 70db15e: Edit a project's settings on Windows and Linux: setup and teardown, run commands and terminals, ports per worktree, branches, tools, reusable folders, automations and your branch prefix, from the project's right-click menu.
- 70db15e: Settings on Windows and Linux open in a window of their own: theme, launch screen, updates and privacy, agent defaults, accounts, automations, worktrees, notifications, remote access, device hosts and a list of keyboard shortcuts.
- 70db15e: Argus for Windows and Linux opens in three panels: your projects and sessions in the sidebar, with New Session, Rename, Merge and Delete on a right click, the session's chat in the middle, and a resizable side panel with its tabs. Inbox, Agents, Teammates, automations, Quick Run, Pull Requests, Issues, Blueprints, Skills and Usage open from the sidebar, with back and forward.
- 70db15e: Interactive terminals in the runtime panel: open as many as you like from the + menu, run the project's run commands from above them, and copy and paste with Ctrl+Shift+C and Ctrl+Shift+V.
- 70db15e: HTML files preview in a sandboxed web view, Mermaid diagrams in chat are drawn, and Artifacts open in a window of their own. The web view downloads once, on first use.
- c6a4d12: When Xcode's DeviceHub takes over a simulator so taps, buttons and typing stop reaching it, Argus now says so above the device and offers a Restart simulator button that brings it back once DeviceHub is closed.
- 9e184f6: Type in any language on iOS simulators and Android devices: accented letters, emoji, Chinese and Japanese, and text from input methods now reach the device from the Mac, the phones and the web. ⌘V in the device view pastes the Mac's clipboard into it, and the phones get a Paste button.
- cd5aeee: Device Tools can turn on VoiceOver, Bold Text, Reduce Motion, Reduce Transparency, Button Shapes, Smart Invert and colour filters on a simulator, and TalkBack, Bold Text and Show Layout Bounds on Android.
- fd41198: A Tools button on a device's live screen opens Device Tools: light and dark mode, text size, mock location, the foreground app's permissions, restarting it, a test push, opening a URL and, on Android devices, Wi-Fi and mobile data. Android devices can now be rotated from the phone too.
- 561f204: Device Tools has a Hardware section: press a simulator's or Android device's Lock or Power and volume buttons, and take a screenshot of it to share, copy or save to Photos.
- fd41198: A Tools button on a device's live screen opens Device Tools: light and dark mode, text size, mock location, the foreground app's permissions, restarting it, a test push, opening a URL and, on Android, Wi-Fi and mobile data. Android devices can now be rotated from the phone too.
- cd5aeee: The web client has Device Tools: open it from a device's toolbar to change appearance, accessibility, location, permissions and more, press its hardware buttons and take a screenshot.
- fd41198: Device Tools in the device toolbar: switch a simulator or Android device between light and dark mode, change its text size, mock its location, grant or revoke the foreground app's permissions, restart the app, send a test push, open a URL and toggle Wi-Fi. Android devices can now be rotated too.
- f8f2ee9: Settings → Worktrees → Disk shows how much space old build output takes — Xcode build data of deleted worktrees, simulators of removed projects, leftovers and released worktree folders — and reclaims it with one tap, or automatically. Projects can mark their own build output as disposable.
- 65094c3: The docs now live at argus.houwert.dev/docs, next to the landing page, and read well on a phone in light and dark.
- 1c65d3f: Sessions can run on Factory Droid, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- de54cc2: Sessions can run on Goose, with whichever model provider you set it up with, and with its chat, tool cards, permission prompts, interrupts and models in Argus. Goose asks before using its tools, so your permission mode decides.
- 0146115: Argus now fits in half a screen. As the window narrows, the sidebar hides first, then a right side panel moves to the bottom, then the git view's sidebar folds away, and each comes back once there's room.
- 70db15e: Paired to a Windows or Linux computer, your phone and the browser hide the Mac-only parts, like iOS simulators and Handoff.
- 82cbb2b: Sessions can run on Moonshot's Kimi Code, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 955b889: Sessions can run on Xiaomi's MiMo Code, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 7d168bb: When an agent hits its plan limit, the chat now shows a quiet note saying when it continues or which account it switched to, instead of looking like a reply from the agent.
- fc48bb0: Boot a shut-down simulator or emulator from your phone or the web, and shut one down from its menu. Booting opens the device once it's up.
- 186ba05: A project's menu in the sidebar and on Home offers to pull its main checkout when it's behind origin, without opening it first.
- 664f093: Sessions can run on Qwen Code, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- f8f2ee9: Deleting a session now resets its worktree folder and keeps it for the next session, so build caches stay warm. Nothing from the old session carries over except the build caches a project lists under Project Settings → Reusable folders.
- 8504dac: Runner pickers, Accounts and Set Up a Runner show each runner's logo next to its name.
- bd9125b: Automation and teammate settings are now proper settings screens: a list of pages, each showing what it's set to, opening one focused page at a time. Projects list only the ones in scope, with Add Projects to pick more.
- 0146115: The side panel can now dock along the bottom of the window. Pick Right or Bottom in Settings → Appearance, or from the View menu.
- 9e184f6: iOS simulators now use the Mac's keyboard layout, as Simulator.app does, so keys on a German, French or other keyboard land as they're labelled. Turn it off in Settings → Tools.
- 2a60712: After a few finished agent turns, Argus asks once whether you'd like to star it on GitHub, starring it in one tap when GitHub's command line tool is signed in. "Not now" asks once more later, and Settings can turn it off.
- 99eb118: Give a teammate its own autonomy per project, so it can auto-merge in one repository and only propose in the others. A teammate allowed to can now approve and merge other people's pull requests in those projects.
- fa81eb1: Pressing a button on the TV remote now gives a light haptic tap.
- fbc3fc4: Usage meters now show a labelled Pace marker on the bar, showing where your usage would be if you spread it evenly across the window.
- 0d53747: argus.houwert.dev now says plainly what Argus is: an open-source, MIT licensed IDE for running coding agents in parallel on your own subscription, with the supported agents, a sample project config and the command line. The page can now be found through search engines.
- 5dbfa8b: argus.houwert.dev now opens on a page about Argus, with a download for the Mac and a button to open Argus in your browser.
- 0064d6d: argus.houwert.dev now shows how to control agents and their simulators and emulators from the iPhone, Android and web apps, and how a huddle shares one agent and one device with a link.

### Patch Changes

- 3ec1afb: Linking a computer that was approved but restarted before you confirmed the code now finishes the link instead of failing, and the approving device waits until the computer confirms the code.
- 421ebd7: The device list no longer hangs when a running Android emulator stops answering.
- f546634: Signing in to claude.ai with Google from an Artifact now works and stays signed in, instead of ending on a blank page.
- 88216da: Multi-line setup and run scripts imported from a Conductor config now run on Linux.
- 5fb8e11: The DeviceHub warning now goes away once the simulator has been restarted, even while DeviceHub is still open.
- cd5aeee: The Tools button no longer shows for iOS simulators on a computer that can't run them, where it could only fail.
- a5ad543: Links between docs pages on argus.houwert.dev go to the right page.
- 7d90ddd: Language server help links and the browser's start page open argus.houwert.dev.
- 6e54acd: A simulator that was just booted or restarted now reports itself upright, so its rotation and the DeviceHub warning reach every viewer straight away.
- 6a20b72: Install Argus for Mac with Homebrew: `brew install --cask douwebos/tap/argus`.
- 35da307: Images attached to a chat message in the browser now open full size when you click them.
- 70db15e: A Windows or Linux computer joining your account no longer breaks it for your other devices, and the account lists it by its platform.
- f107be7: Pull request numbers over 999 no longer show a thousands separator (#5323, not #5,323), and GitLab merge requests show as !123 in the Project Home badge, the diff scope menu and the close confirmation.
- a42d8c6: Renaming a scratch pad now shows its new name right away.
- f7f9d84: Deleting a scratch pad no longer asks about a worktree or a branch it doesn't have.
- 65a944c: A secret request that times out no longer leaves its agent stuck showing that it is waiting on you.
- 354cb3c: Short sent messages like "yes" get a bubble that fits their text again.
- 2d119f1: Side questions asked from the phone no longer fail with "didn't answer in time" while the answer is still being written.
- 9ff422d: A simulator showing a still screen now uses almost no CPU: its picture is only captured when the screen actually changes.
- 9ff422d: Simulator screens viewed from the web, iPhone or Android app no longer drop a frame at every keyframe.
- 0146115: Dragging a divider in the Mac app, like the side panel's edge or the git view's panes, now follows the pointer smoothly instead of jittering.
- 8d851cd: A question, permission or secret request from a sub-agent now shows at the bottom of the chat, where you can answer it, instead of inside the sub-agent's step far up the conversation.
- 8906ab5: A teammate's screen now has an Enabled switch in the toolbar, so you can turn on a new teammate, which starts paused, without hunting for it in a menu.
- 70efcd8: On an Apple TV simulator, the remote's Menu button now goes back a screen instead of home, and Home goes to the home screen instead of opening Control Center.
- 5640834: Argus checks for and downloads updates from argus.houwert.dev.
- 89060ff: Argus in the browser now lives at argus.houwert.dev/app, on its own address, so its keys are kept apart from the rest of houwert.dev. Old houwert.dev/argus/app links take you there.
- 61085d9: Long notes in a chat, like when a plan limit pauses it, now wrap onto several lines instead of being cut off.

## 0.84.0

### Minor Changes

- 2652486: Each teammate now has one chat, like a direct message. Duty reports land there instead of in whichever conversation was newest, so they no longer show up in a Slack thread. Slack, Linear and handoff conversations open from Threads, and Start Fresh begins a new chat that keeps the teammate's memory.

### Patch Changes

- b8f8eac: When an agent picks back up on its own, because a background agent or command finished, a scheduled check-in came due or another agent wrote to it, the chat now shows a divider saying why, instead of the agent appearing to carry on unprompted.
- b368750: A worktree a session's agent makes for one of its subagents is now listed under that session instead of as a separate session. Deleting the session also removes its subagent worktrees when their work has already landed; any with unsaved changes or unmerged commits stay, listed on their own.
- a60f900: A long chat with a teammate no longer starts over after 200 turns. On Claude Code the chat continues and compacts its context. On runners that can't compact, the fresh chat starts with a summary of the old one.
- 57fb35d: Teammates and their conversations are now ordered by the latest message, like a chat app, and show when that message was sent instead of when the conversation was last opened.

## 0.83.0

### Minor Changes

- 0cec0a9: Agents keep running when Argus quits, updates or crashes, and Argus picks them back up mid-turn when it opens again, with anything they asked in the meantime waiting for you.
- 34864bd: Word, PowerPoint, Excel and RTF files attached to a message now reach the agent as their text, not only as a file it can't open.
- cf0cc51: Automations can continue the previous run's conversation instead of starting fresh each time, and start fresh with a note when that conversation is gone.
- 783c11f: Automations can run a precheck command before each run: when it exits non-zero or takes too long, the run is skipped with the command's output as the reason.
- 468509b: Update the bundled conductor CLI to v0.35.0.
- d91201a: Clone Repository adds a project straight from a git URL, an ssh address or owner/repo: pick the folder and name, watch its progress, cancel it if you need to, and it opens once cloned — from the Mac or your phone.
- 00ce3ba: Code blocks have a copy button that copies just that code. In a chat on the Mac it shows while you hover over the block; everywhere else, including on iPhone and Android, it sits in the block's corner.
- f213af9: The code view's status bar shows who last changed the line you're on, when, and the commit's summary; click it to open the commit in History. Turn on Inline blame in Settings → Editor to show the same at the end of the line.
- f0cfa0a: A cross-project session's details show each repository's own branch, push, pull request and changes, so a linked repository lands without a trip to its Git view.
- c410412: A session can span several projects: when a message links another project, Argus offers to give the session a worktree of it on the same branch, set up by that project. The agent works in every repository, the git view lists each one, and each is merged or opened as a pull request on its own; deleting the session removes every worktree.
- 8385d22: HTML files open rendered in a sandboxed preview that loads the worktree's own styles, scripts and images but stays off the network unless you allow it.
- a554b27: Files too large to open whole now open read-only, a page at a time, instead of showing "too large".
- 6651578: Diffs and the code view now mark which lines an agent wrote and which a person edited afterwards, with a legend and counts.
- 9325235: Change any keyboard shortcut in Settings → Keyboard: record a new key, see when two commands clash or macOS already uses the key, and reset one or all of them. Menus, the command palette and tooltips show your keys.
- 02ab3f7: Mirror a window of any app on your Mac in the Device tab, and click, scroll and type into it. Turn on macOS apps in Settings → Tools; Argus walks you through the Screen Recording and Accessibility permissions it needs, and agents can drive the same apps.
- 6d3f303: A message that came from Slack or Linear links its sender badge to the Slack message or Linear comment it was sent from.
- 4b7caba: A message sent while an agent is working now reaches it at its next step, like typing in Claude Code's terminal, instead of waiting for the whole turn to end. Choose Send After This Turn to queue it instead.
- b2ddc5c: Jupyter notebooks open as their cells, with rendered Markdown, highlighted code and the outputs saved with each cell: text, tables, charts and errors.
- c4f00ce: Word, Excel, PowerPoint, Keynote, Pages and Numbers files open in a preview on the Mac and iPhone, and in an installed app from Android.
- 3bb81fa: The command palette jumps straight to any chat, terminal, run or open file across your sessions, and the session switcher (⇧⌘O) finds chats too.
- eca6054: Connect or disconnect Linear and Figma with an API key and Slack with its app's tokens from your phone, and Linear and Figma from the web client too. The keys go to your computer and never come back.
- abd01e0: Search from Home on your phone finds agents, sessions and teammates by name and opens the one you tap.
- 9ec7392: Each picked element has its own note field, and the note goes to the agent next to that element.
- 5cfdb44: Elements picked in the browser now come with the file and line they're written in for React 19, Vue and Svelte apps too, read from the dev server's source maps when the framework doesn't say, with paths relative to the project.
- 0361495: Elements picked in the browser or a device are kept with the chat's draft, so they survive switching away and relaunching until the message is sent.
- 4edf77d: A session's Changes view can show its open pull request as pushed, so you can comment on what CI and reviewers see and send those comments straight to the agent instead of posting them on GitHub.
- a84870c: Quitting with agents running now offers Keep Running, Stop Agents or Cancel, and a new setting under Agents decides it for you.
- 097c295: Archive a session to hide it from the list without deleting it, and restore it from the new Archived screen.
- f39c703: Mark a session as unread to keep it under Needs you until you open it again, or mark it read without opening it.
- 68da592: Give a session a status — To do, In progress, In review or Done — and a one-line note, shown on its row. Agents can set it too.
- c2fb33e: A Skills screen lists the Claude Code and Codex skills on your computer, yours and each project's, and installs new ones from a git or gist URL, a folder or a .skill file, then updates or removes them — from the Mac or your phone.
- d8be1ea: Share a skill as a gist or a GitHub repository and get a link anyone can install it from, or save it as a .skill file on the Mac.
- 3ac42f3: Slack setup creates the Slack app for you from a configuration token, named after you so teammates who run their own Argus each get a bot they can tell apart.
- cabb3f7: Slack messages now go to Argus, a built-in teammate that answers questions across your projects and proposes work with a Start button in the thread instead of starting a session straight away. Pick per workspace whether untagged messages go to a teammate or a project session, delete a finished session from its Slack message, and get a suggestion when an `@handle` doesn't match any teammate.
- 12cbcb4: Connect Argus to several Slack workspaces, each with its own bot, owner, members and projects. Phones list every connected workspace.
- 549e338: Click a column header on the Agents overview to sort agents by name, status, branch, session or project; status sorts by urgency, with agents waiting on you first. Click it again to reverse the order, and Argus remembers your choice. Each agent's status shows as a colored badge matching its status dot.
- b3dca49: Agent replies now stream into the chat as they're written, and thinking shows in the working indicator. Turn it off with Stream agent replies in Settings → Agents.
- cbd1cdf: Teammate conversations that were mid-reply when Argus quit or crashed pick themselves back up when it starts again, and say they were interrupted if that keeps happening.
- 1aca827: When a teammate's duty finishes, the teammate tells you what it found in its conversation, with the full report a tap away, and you can reply to it right there.
- 86d2d04: A teammate conversation that stops short now says why, such as a usage limit, a sign-in or a crash, and offers Resume in the app and in Slack.
- fe09d9d: You now get a notification when a teammate messages you or reports on a duty, however short the reply, and tapping it opens that chat. Nothing arrives while the chat is already on screen, and a new Teammate messages setting turns them off.
- d847fbd: A teammate with a message you haven't read now shows a count beside Teammates in the sidebar and a Teammates section on Home. Opening the conversation marks it read.
- e154b59: Automations now live inside Teammates: start a teammate from scratch or describe one in a sentence, and find plain scheduled automations under Background automations at the foot of the Teammates list.
- c0e9126: Teammates are listed like conversations, with what you last talked about, who is busy and when each was last active, and an empty conversation greets you with the teammate.
- fec81c1: A new Upcoming view lists the next run of every automation and teammate duty, soonest first, and what each one is waiting on: a usage limit reset, an approval, a run still going, or being paused.
- 96ebfe5: Argus warns you once per usage window when a plan limit reaches 90% (set it in Settings → General), naming the runner and when it resets, with a button to switch to another Claude account that has room.
- 5586c30: Voice mode waits longer before sending what you said, and Voice settings let you choose how long a pause sends it.

### Patch Changes

- 549e338: A project's agent dots turn amber when an agent is waiting on you, the same as everywhere else.
- 6a2f335: Agents may start their own long-running processes again, as long as they don't clash with the project's run commands, and pick their own tools for device work, with conductor available among them.
- abca902: ⌘⌫ in a text field deletes text again instead of asking to delete the session.
- 00ce3ba: Code blocks in a chat that are wider than the column scroll sideways again with a trackpad swipe or Shift and the mouse wheel.
- 605f20b: The Changes row on a session's context card opens the side panel's Diff, keeping the chat in view.
- 14fdd0d: A push or pull from a session's details card that fails now shows the same message with fixes, like Pull Then Push, as one run from the menu or a shortcut.
- ca3d228: The Automations list no longer shows teammates' duties; they stay on their teammate's page.
- c4267ca: The chat composer's settings stay on one row above the send buttons instead of stacking one per line when space runs short.
- e404caa: The file and slash-command suggestions above the composer now show while the keyboard is open.
- 6fec859: When an agent answers you and then starts working, its answer stays visible above the folded work instead of being tucked away with the tool calls.
- bf7e5d5: Dictation, voice mode and camera capture ask for permission again instead of failing straight away.
- 514a5ec: Sheets no longer show the window's black background behind their content, such as when editing a queued message.
- 6d6fd01: Voice mode on the Mac hears you again: what you say shows up as you talk, and a pause sends it.
- cb3e22e: Teammate report and handoff dividers in a chat no longer show the copy, edit and fork buttons on hover, which covered the link to open the report.
- 216dd87: Git messages that float over a session, like a rejected push with its fixes, now have a solid background so the chat underneath no longer shows through.
- b798d0a: The command palette and session switcher take the keyboard as soon as they open, even when a terminal or the browser had focus.
- e8770cd: Pasting text and an image together into the message box now keeps the text as well as attaching the image.
- ddf8182: Going back from a session's Git or Code panel no longer makes the sidebar reopen that panel the next time you open the session.
- 5ca758a: A Slack message reaches a teammate only when it starts with its `@handle`, so a message that merely begins with a word like "reviewer" is no longer handed to that teammate.
- 3d65483: Tables in agent replies posted to Slack now read as bulleted lists instead of hard-to-read code blocks.
- 83dc7b0: Agents run much like Claude Code in the terminal: Argus adds only a few lines of instructions, so they answer directly instead of spawning helper agents, checking devices or comparing designs unless the task calls for it.
- 00db618: Messages Argus sends an agent on its own, such as pull request watch updates, triage and conflict-fix prompts, and the kickoff after continuing on another runner, are now labelled so they no longer look like yours.
- ac7cf9e: Every card in the New Teammate gallery is the same height.
- a94f2ce: The Teammates list and each teammate's conversation now show its @handle, so you know what to type to reach it from Slack.
- e7dbdf0: A terminal no longer goes blank when you maximize or restore its panel.
- 53a6a1a: Voice mode no longer sends a lone "." from background noise, and on the Mac it ignores keyboard clicks while you type.

## 0.82.0

### Minor Changes

- 3e699be: The code view renders Markdown files, with a Source / Preview / Split switch, and opens PDFs and images instead of handing them to another app.
- 3a8b3c7: The file viewer renders Markdown, PDFs and images, and Mermaid diagrams in chats and Markdown files are drawn with zoom and pan.
- 90a0b0a: The file viewer renders Markdown, PDFs and images, and Mermaid diagrams in chats and Markdown files are drawn with zoom and pan.
- e6e5501: Forward a paired Mac's dev-server ports to your own localhost in one click, from Runtimes or the session browser, to open them in your own browser and devtools.
- 81d3d84: Mermaid diagrams in agent replies are drawn in the chat, with zoom, pan, full-size view and Copy Source.
- 073c02c: Voice mode reads an agent's replies and permission prompts aloud, then listens: pause to send what you said, or say "allow" or "deny" to answer a prompt. Turn it on with the waveform button in the message field; voice, speed and "only speak in the background" are in Settings.

## 0.81.0

### Minor Changes

- 048daf0: Each device now chooses whether it's alerted when an agent needs you and when it finishes — say, the Mac gets both and your phone only what needs you. Set it under Settings → General → Notifications on the Mac and Settings → Alerts on the phones and in the browser; your computer stops sending a phone anything it turned off.
- de79fd7: Argus comes to Android: pair your phone with your computer to follow and steer agents, approve permission prompts right from the notification, and keep an eye on working agents from home-screen widgets.
- 157a8f5: Android phones on your Argus account show as Android phones, and a device type an older app doesn't recognize shows as a plain device instead of breaking the account.
- 157a8f5: An Android phone joins your Argus account as an Android phone instead of an iPhone.
- de79fd7: The Android app asks once how much anonymous usage data to share, the same choice as on the Mac and iPhone, and sends crash reports only when you opt in.
- e40b29c: Projects can switch Claude accounts automatically when one reaches its usage limit: the agent moves to your signed-in account with the most usage left and keeps going.
- cd28222: Automations can now start from events: a new issue or pull request, an assignment, a review request, a red CI run on your pull request, or a mention on GitHub, GitLab or Linear, or a signed webhook from any other service. The run gets the event itself, such as the failing log or the comment, and three new templates use these triggers: Fix my red CI, Review requested and Triage new issues.
- 881e472: Update the bundled conductor CLI to v0.34.6.
- 60acc0b: The side panel's Diff tab now looks and works like the git view's Changes: a filter, Grove's file rows with stage checkboxes, conflicts resolved in place, and a much faster list for thousands of changed files. The git view shows its files over the diff when the window is too narrow for two columns.
- 4750928: The message field has a ⋮ menu, and choosing the Claude account a chat runs on now lives in its Account submenu.
- 5ee0ed7: Git shortcuts work: push, pull, fetch, new branch, merge, rebase, stash, commit, snapshot and undo run from their keys, and say why when they can't.
- c3f6d92: The git view takes Grove's layout: its views switch with a row of pills, with the rest under More, and every view sits in cards, including Settings, Hooks, Submodules, Bisect and Pull Requests. History keeps the selected commit's date in view when it opens.
- 093f682: Continuing a chat on another account after a usage limit now offers to continue its spawned agents that ran out too, on the same account.
- 1105431: Capture cards and cameras connected to your Mac are back in the device picker, under Video Inputs, to watch live. They're only offered for sessions on this Mac.
- b95d5fd: Agents you haven't used for an hour pause to free memory and show a snooze icon; your next message picks the same conversation back up. Change the timeout in Settings → Agents.
- c20e088: Runtimes shows the ports and other workspace environment variables Argus gave each run command.
- 6b38451: Blame shows the file list beside the file in Grove's style, with each change's author and newer changes tinted more strongly, a banner when a file has no earlier revision, and ⌘C to copy the selected lines.
- a3c9857: Diffs highlight syntax and changed words, wrap long lines, and show image and Git LFS changes. Drag along a line to copy part of it.
- 813863b: The git panel's dialogs are new: Push picks its tags and remote branch with suggestions, Pull suggests the session's base branch, New Branch can track, pin and record a parent, Delete Branch warns about unmerged commits and can delete the remote branch too, and Set Upstream lists the remote branches. Remotes are renamed and repointed in one dialog.
- 011aa56: History shows the commit graph beside the selected commit with day headers, and its changed files open into their diffs. Return or a double-click checks out a commit after asking, ⌘C copies the selected SHAs, and Compare can merge or rebase the two branches from the project root.
- 21c8df1: The git sidebar, Stashes, Reflog and Branches Review take Grove's look: branches in folders with a filter and drag and drop to merge, rebase, pull and push, the sidebar in worktree sessions too, a stash's files over its diff, and the reflog entry's changed files.
- 7d0481e: The git panel's Changes view is new: conflicts are resolved right beside your files with both versions above an editable result, Return or a double-click opens a file, selected files can be stashed on their own, and Claude's draft and Review sit beside the commit options.
- 7484412: The computer screen shows its integrations, including whether Slack is connected and which channel goes to which project. Automations triggered by Slack messages show their channel.
- 7484412: Automations can run on a Slack message in a channel, matching any message, a prefix or a keyword, and can post their reports to a Slack channel.
- 7484412: Start and steer agents from Slack: mention the Argus bot or message it, and the agent's progress, reply and approval prompts come back in the thread. Connect your own Slack app in Settings → Integrations.
- 7484412: The computer page shows whether Slack is connected, who owns the bot and which channel goes to which project. Automations triggered by Slack messages show their channel.
- 7484412: Settings → Integrations → Slack connects your Slack app and sets who may use it, a default project and a project per channel. The automation editor can trigger on Slack messages and post reports to a channel.
- 57d9631: Teammates can ask each other for help by handle, and the answer comes back to the one that asked.
- 6ee5733: Mention a teammate in one of your Linear comments and it answers as a reply on that comment.
- 689f57b: Start a Slack message to Argus with a teammate's handle to talk to that teammate in the thread; it answers under its own name.
- 57d9631: The web client lists your teammates: talk to them, add one from the gallery, and edit its profile, duties and memory from the browser.
- 6e9d3f1: Teammates: named, long-lived agents with their own persona, one memory and several automations as their duties. Start one from the gallery, or promote an automation you already have.

### Patch Changes

- 32f1c73: Agents running under an extra Claude account no longer pick up another account's organization policy, which could stop plugins from loading at startup.
- fbd4db0: The account screen keeps showing your name and email after the sign-in session expires.
- 68a56d6: Plugins no longer reinstall themselves, and sometimes go missing, when agents and Claude Code in the terminal run under different Claude accounts.
- 959d9dc: A chat you cleared stays cleared when it resumes or comes back as a pinned chat.
- e24b8ef: Resolving a conflict on a paired computer edits that computer's file, and saving is off when the file can't be read, so it can no longer be emptied. Actions that need the files on this Mac are off for paired computers.
- 0e71b7b: Chat costs no longer count earlier turns again, so automation budgets don't stop runs early.
- 69ceb6a: Messages and settings changes sent to an agent whose process has ended report an error instead of hanging or disappearing.
- c93fc45: Diffs no longer end with an empty extra line.
- de413f2: A new, empty chat shows the start title again with the composer at the bottom, and no longer sits on its loading state on iPhone.
- f310bb4: An agent whose restart fails after an account switch or rewind says so, instead of looking ready.
- 74b628b: Fetch, pull and push in the git view recover from another fetch racing them and from remotes that stop responding, and offer Retry when they can't.
- dccfdc3: The iPhone app no longer offers starting a prompt on several runners to compare them; compare runs started on the Mac still open on the phone.
- 3b31eed: Chat replies no longer cut off the edge of letters at the start of a line.
- 223c4f2: A project with no sessions no longer folds on Home: its name opens the main checkout and shows what its agent is doing.
- 451a054: Stopping an agent can no longer force-quit another process that took over its process id.
- fca7abe: Fix the chat input and agent tabs going off screen when a chat hits its usage limit.
- be0c954: Resuming, rewinding and forking chats in a folder with a very long path use the chat's own history again instead of an old copy.
- f7e78ea: File ▸ Save and Save All are back in the menu, so ⌘S saves the file open in the code view again.
- f21c3d6: The toolbar no longer turns grey with a line under it when Argus is in fullscreen.
- ff1e1a4: Linked projects and other chips on a message now show below it instead of above.
- f0b029d: Leftover output and permission prompts from before an agent restarted no longer show up in it.
- 1d5f005: Switching the account of a pinned or resumed chat before you send to it keeps its history.
- a5a1ae9: After rewinding a chat without resending, the agent is ready again: your next message is sent instead of waiting in the queue.
- c1e0a2d: In a worktree session, Reflog and Branches Review no longer create or delete branches, which only the project root may do.

## 0.80.0

### Minor Changes

- 8016e49: Start new projects from your own blueprints: pick one, enter a name and a description, and Argus creates the GitHub repository, adds the project and starts an agent that sets it up like your reference apps. Blueprints can be generated from existing projects, and Claude can revise their instructions when you say what it got wrong.

### Patch Changes

- a8e316d: Shutting down or closing an agent now lives in its tab's long-press menu instead of the toolbar.
- d629068: Home lists projects flat instead of in rounded cards, and separates the sessions that need you from the rest.
- ce16f82: Tapping a project on Home opens its main checkout, as on the Mac; the chevron folds it.
- 95d4408: Fixes the black band behind the search field when picking Linear issues.
- 234c5e1: Loading screens, like opening a chat, show a spinner instead of three dots.
- 8899a73: Fixes Start Agent staying disabled in the New Session sheet after picking a Linear issue.
- 2c4b7ea: Tapping a Claude account under the pooled plan limits now expands its own session and weekly meters, pace included, instead of opening a small popup.
- 0766c93: A signed-out Claude account now says it needs signing in again on the usage screen, instead of claiming it has no plan limits.

## 0.79.0

### Minor Changes

- 90806be: Select an element straight on a live simulator or emulator and attach it to the chat, the way the Browser tab does: hover to see what you'd pick, click to attach it.
- b9a8e3b: Home lists each project as a collapsible card with its sessions, like the Mac sidebar: what needs you first, then active work, with done and snoozed sessions folded away. Folded cards and sections stay that way between launches.
- a104bbb: Each session now has a Timeline of its agent turns with what each one changed, and you can put the files back to where any turn ended, then undo it, without touching the conversation.
- 813f18a: Session lists sort by their most recent message from you or an agent, so the conversations you're in sit at the top of each group.

### Patch Changes

- 4a4c80c: Each agent keeps its temporary files in a folder of its own, removed when the agent or its session closes, so they no longer pile up.
- 94ba99f: A chat that's still loading shows a loading indicator instead of "Nothing yet", and one that times out says it couldn't load instead of looking empty.
- 11c3d25: An agent attaching conductor to an external browser over CDP no longer takes over its own Argus browser; it's asked to name the browser it means instead.
- c166170: Starting a proposal from the inbox no longer leaves its card cut off.
- abec2b1: Chat messages and inbox cards on the iPhone show all their text instead of sometimes cutting off the end.
- 7056106: Fix the window losing its toolbar and chat input when a chat hits its usage limit.
- 5e90f24: The agents' Live Activity lists only running agents, without the trailing step line, and fits on the Lock Screen instead of getting cut off.
- 6401dc4: Buttons, loading text and status labels no longer end in an ellipsis.
- 28401ee: The side question popover grows with its questions and answers instead of squeezing them into a sliver.
- b83d343: Usage shows one loading indicator while it reads usage for the first time, instead of a second spinner next to the range picker.

## 0.78.0

### Minor Changes

- 73cb6de: Attach any file to a chat message, not just images: Choose File on iPhone sends it to your computer for the agent to read, and the Mac's attach button takes any file too.
- dee8a7d: Update the bundled conductor CLI to v0.34.4.
- e6ce99f: Joining a huddle from the web looks like the rest of Argus: the app icon, a step-by-step path in, a preview of the request the host sees, and what you can do once you're let in.
- 5ba56a5: On a wide screen, a web huddle shows the device and the room chat as tabs in one side panel, like the Mac app, instead of two columns.
- 04db582: While remote access is on, a plugged-in Mac now stays awake with the lid closed, so your phone stays connected and agents keep running. Turn it off under Settings → Remote.
- d7f8ed9: Project Settings → Branch protection has a "Protect the default branch" switch. When it's on, sessions hide Push on the default branch and Merge into it, and work lands through a pull request instead.

### Patch Changes

- 8007ce7: The Continue on and Move to submenus in an agent's menu stay open while agents are working instead of flickering.
- a1c771a: Branch lists and pickers show the repository's default branch first.
- 5237b55: The message box in a web huddle now spans the full width instead of sitting behind a strip on the left.
- fe035d9: A huddle's browser tab is named after the shared agent.
- ba11e15: Tables in chats keep long cells wrapped inside their own column instead of running back to the left edge.
- f45137d: Agents get MCP servers from Claude Code plugins straight from Claude Code, so organization-synced plugins show up and plugin servers can sign in from the MCP list instead of failing on a stale token.
- d8bc3c5: The MCP list in Settings now includes servers from plugins your organization syncs to Claude Code.
- 01c453e: The MCP servers list no longer spills past its edges while a server is signing in; its buttons wrap onto a new line instead.
- f666bf2: Session Usage stays current while agents run, instead of showing the value from when it was first opened.
- 468b5cf: Copying text from a chat now copies everything that's highlighted, also after growing a double-clicked word with Shift and the arrow keys.
- c0e4b40: The web app now shows the Argus icon in the browser tab and on a phone's home screen.
- f49ba1d: The web app's TV remote now matches the Mac app's: a full-size clickpad under the picture with Menu, Play/Pause and Home (Back and Home on Android TV), and only one "Take control" button while someone else is driving.

## 0.77.0

### Minor Changes

- fd12912: Sign in to, reconnect, enable or disable an agent's MCP servers from its MCP servers list, without opening a terminal.

### Patch Changes

- 3391101: Answering an agent's question or plan no longer leaves its session under Needs you while the agent works on.
- e9f267a: The git sidebar no longer scrolls up under the window's toolbar.
- 99abf26: A session whose agent is running again no longer stays under Needs you.

## 0.76.0

### Minor Changes

- c789cb6: Move a chat to another session or project from its agent's menu. The conversation carries on there with its full history, in an existing session or a new one.

### Patch Changes

- 4ce8b1c: The composer's slash command and mention suggestions no longer let the text underneath show through.

## 0.75.1

### Patch Changes

- 82537b1: A session's details show one line with how much of the current usage session the agent has used, instead of every plan meter.

## 0.75.0

### Minor Changes

- 0eb82f3: Your Mac and iPhone now stay on your Argus account when the sign-in runs out, and keep syncing. You're asked to sign in again only to add a new device, reset or delete your account, and a device another one removed says so, with Join again.
- d21c81f: Settings → Claude Accounts is now Accounts, and also shows whether each of your computer's other runners is installed and signed in.
- d21c81f: Settings → Claude Accounts is now Accounts: your Claude accounts first, then every other runner with whether it's installed and signed in, and Install, Sign In, Sign Out and Check Again on each.
- 0c66048: Agents that only support local MCP servers, like Cursor, now get the Argus tools too: device control, pull request watching and spawning other agents.
- 76cf74e: An orchestrating agent can hand a child agent several devices, such as an iPhone and an iPad, and the child's instructions list every device it holds.
- 76cf74e: While Linear or Figma is connected, agents are told to read the ticket and its designs before coding and to compare the app with the design after their last change.
- 76cf74e: Agents now know your project's related projects and their run commands, so they start a backend's dev server in a visible Argus terminal instead of in the background.
- 76cf74e: An orchestrating agent can start a child agent with device control off, for a run that must not touch simulators, emulators or the browser.
- 8917a29: Add an `argus` command line tool that starts, messages and waits on agents from a terminal or a script, with exit codes for failed and waiting agents.
- 7e77baa: Codex, Gemini CLI, Antigravity, Kiro, OpenCode, Cursor, Grok Build and fx chats can now edit or fork from an earlier message and answer side questions. ACP agents that offer a reasoning level get the effort picker, and Send now on a queued message stops their turn and sends it straight away.
- 11a77d7: Claude Code agents can publish Artifacts again. A published Artifact opens in the session's side panel on the Mac, and from its card in the chat on iPhone. Turn it off in Settings → Agents.
- 2b44b5a: Slash commands sent to the agent, like `/compact`, show as a chip in the chat, with anything typed after them as the message text.
- 67cccc9: Start one prompt on two to five runners or models at once and compare the results side by side: changes, run and test status, review comments, cost, tokens and a screenshot of each one's simulator or browser. Keep this one merges the winner or opens its pull request and deletes the rest.
- d7817b4: Dictate messages with the new mic button in the chat composer, or hold ⌥Space on the Mac. Speech is transcribed on your device and lands in the message for you to review before sending.
- 91bbde0: Continue a chat on another installed agent, such as Codex, Gemini or Cursor, from the agent's menu or the usage-limit card. The new agent picks up from the chat so far, and the transcript marks where it took over.
- a41cae6: Add any agent that speaks the Agent Client Protocol, like Goose or Qwen Code, under Settings → Custom runners by giving its command. It then appears in every runner picker with chat, permissions and the model picker working like the built-in ACP agents.
- 68ae31a: Claude can draft your commit message from the changes and the session's chat: press the sparkles button (⌥⌘G) in the Mac's commit composer or Draft on the phone, then edit it before committing. Drafts follow the repository's conventions or your own instructions from Settings → Git, and Fill In with Claude now drafts the pull request title in the same style.
- 966eca5: Projects hosted on GitLab, including self-hosted instances, now get the same merge request support as GitHub pull requests: the state icon on each session, the Pull Requests list and detail, opening a merge request, watched pipelines that wake the agent when a job fails, and GitLab issues as an automation source. It goes through the GitLab CLI (`glab`), so sign in with `glab auth login`.
- 0cc21d0: Filter the Inbox by the automation that raised each item or by project. A run's report now shows its proposals as cards you can act on right there, instead of a link to the Inbox.
- 7a22939: The iPhone app works with Siri, Shortcuts and Spotlight: start an agent on a project, message an agent, approve a waiting request, ask which agents need you, run an automation or open a session, and find your sessions in Spotlight.
- ac34076: Working agents now show as a Live Activity on the Lock Screen and in the Dynamic Island, with their progress and Approve and Deny buttons for permission prompts.
- 620f475: The iPhone app keeps the chats, changes, diffs, pull requests and inbox you looked at last, encrypted on the phone, so they stay readable when your computer can't be reached. Replies you send meanwhile wait on the phone and go out when the connection is back.
- 1472615: Share a screenshot, link or text from any app on your iPhone straight into Argus: pick a computer, a project and a new or existing session, add a prompt, and an agent starts on your Mac.
- e66c6b7: The iPhone and iPad chat reads like the Mac's: replies are plain text without a box, the iPad keeps the chat in a centred reading column, and tasks and pending questions or permissions sit at the foot of the chat.
- 19989a4: The iPhone app has Home Screen and Lock Screen widgets for your agents, the inbox and plan usage, plus a Control Center button that starts a new agent.
- e6ecb4d: Agents reading a Linear issue now see the Figma designs it links to, ready to open.
- d43b26f: Rename a session or scratch pad on the Mac from its right-click menu in the sidebar, the same way you rename an agent from its tab.
- 7a433b8: A worktree made outside Argus shows "Setup never ran" in its session card on the Mac, so you can run the project's setup or skip it even once an agent is open.
- 98744a7: Agents can call `refresh_sessions` after creating a git worktree themselves, and any Argus tool that's given an unknown session rescans first, so a new worktree's run commands work straight away. The new worktree also shows up in the apps immediately.
- 56a3cb1: Merging a session that would conflict with its base no longer fails with an error. Argus lists the conflicting files and offers to start an agent that rebases the session and resolves them.
- 45e2c50: Agents outside Argus, like Claude Code in a terminal or a cloud assistant, can now sign in to Argus's MCP server over OAuth. You approve each one under Settings → Remote Access with read only, supervised or full access, and can revoke it there.
- ce742d1: Project Settings can export a project's config as an `.argus.json` file and import one, and shows which settings come from a checked-in `.argus.json`.
- ce742d1: Project settings are now stored on your Mac, so you never have to create or commit an `.argus.json`; a checked-in one still works as a shared baseline underneath. An existing `.argus.local.json` is imported automatically.
- f57e238: Remove a project from Argus with Remove Project… in its sidebar menu on the Mac, or by long-pressing its card on the iPhone. The repository and its worktrees stay on disk.
- 672d1e1: Agents now ask for tokens, PINs and pairing codes through a secure card instead of in chat. What you type never appears in the transcript, and the agent only gets a private file that deletes itself within 24 hours.
- f96857c: A new Guide tab on sessions and pull requests has Claude write a tour of the changes: an ordered set of stops pointing at the lines worth reading, with Look closely flags for judgement calls and mechanical changes grouped at the end. Comment on any line or ask about a stop as you go, then send the review to the agent or post it to GitHub or GitLab as one review.
- 2324f83: Install a runner's CLI and sign in to it straight from its greyed-out picker entry, or from a card on Home when it's your default runner. The commands run in a terminal inside Argus, and the runner is ready to pick as soon as they finish.
- d21c81f: Argus now checks whether Codex, Cursor, Kiro and OpenCode are signed in, and as whom when they say, and can sign you out of Codex, Cursor, Kiro, OpenCode and Grok Build.
- fd403d8: Projects can run teardown commands before a session's worktree is deleted, such as stopping containers started in setup. The delete shows their output, and if one fails you can retry or delete anyway. Importing from Conductor brings its archive script along as the teardown.
- 84e62e3: Sessions that need you now sit at the top of the sidebar, done ones (a merged or closed pull request, or marked done) fold away on their own, and you can snooze a session until a time, when it comes back with a notification.
- 1f5f68d: Start a session on top of another one: it branches from that session's branch, sits under it in the sidebar, and its pull request targets it. Restack moves the whole stack along after a session in it changes, and Land Stack merges it bottom-up, retargeting each pull request as it goes.
- b4379c2: With more than one Claude account signed in, the start composer's model menu lets you pick the account a new agent runs on, so its very first turn uses that account.
- bce7c60: Agents reviewing another agent's transcript now see the subagents it ran, with what each did, and can read any of them in full.
- 3fd572d: Triage a problem with Argus from the command palette or any notification: a read-only agent reads the app's logs, diagnoses what went wrong and drafts a GitHub issue that is only filed once you confirm.
- 59881bc: The session diff can now show just what the agent's last turn changed, any earlier turn, or the whole branch. Line comments and Send Review to Agent work in every scope, and the side panel's Diff tab gets the review bar too.
- 0cd6daa: Usage now covers every agent, not only Claude: Codex, Cursor and Grok plan limits sit next to Claude's, and Cost and Tokens split by runner. The daily automation budget now counts Codex and other agents' spend too.
- eb1c3ca: Choose which models Usage counts from the iPhone too, under Usage → Counted models.
- 09015fc: Usage reads OpenCode, Antigravity, Grok and Cursor history, pools several accounts into one bar per limit, and shows OpenCode Go and Antigravity limits. Set model prices by hand, see each model's trend and cache hit rate, split cost by speed, and check limits with `/usage-limits` or in the agent's details.
- ad074d0: Tick files as viewed while reviewing a pull request or a session's changes: viewed files fold away, a counter tracks your progress, and a file that changes afterwards shows as Changed. On pull requests these are GitHub's own Viewed marks, so github.com shows the same progress.
- 1e29b03: Slash commands sent to the agent, like `/compact`, show as a chip in the web transcript, with anything typed after them as the message text.
- 505f873: Settings → Worktrees → Cleanup removes worktrees of sessions merged or untouched for a while, with an optional disk limit. It lists what would go and how much space each frees, never touches sessions with unsaved work or a running agent, and notes each automatic cleanup in Notifications.

### Patch Changes

- f7eebeb: Settings → Argus Account picks up this Mac's host when it's already on your account, instead of failing to add it. If it's on another account, Move to This Account brings it over.
- d69c346: Settings → Argus Account no longer says this Mac's host is on your account when it isn't, and the instructions for adding another computer read clearly.
- d346ebf: Argus no longer signs you out of your account when it starts without a network connection or before the sign-in service has loaded.
- fe5ff35: The Beta update channel now also offers production releases, so beta installs no longer get stuck when a stable release outpaces the latest beta.
- 817ba16: Restoring a message's checkpoint no longer deletes files that were new and uncommitted when it was taken: checkpoints now capture them.
- 184256a: For an agent that has already started talking, the composer's account menu now ticks the Claude account the agent runs on, and a switch that waits for the current turn says "After this turn". "Follow computer default" only shows before an agent's first message.
- 77ae8ac: The composer's account menu names the Claude account an agent following the computer default runs on, including when it is still on an account the default has since moved away from.
- b7113e7: A question or approval from an agent that has since stopped or been resumed now shows as not answered, instead of a form that could no longer be answered.
- e82fdd2: The Code view's file tree, Quick Open and the phone's file browser list gitignored files like `.env`, so you can open them. Wholly ignored folders such as `node_modules` stay hidden.
- c216d42: The side question button no longer shows before an agent's first message, when there is no conversation to ask about yet.
- 0d7ad94: Errors from a computer now say what went wrong instead of "The operation couldn't be completed (TransportError error 0)".
- dd0c7a7: Comparing branches on the iPhone now says when they merge cleanly, as the Mac does.
- 57ecb2b: Long list items in the iPad chat wrap instead of being cut off.
- f55110c: Opening a long chat lands on its latest messages instead of a blank screen that only filled in once you scrolled.
- c368d16: Tables in chat messages no longer draw rows on top of each other when a cell wraps onto several lines.
- d78c6d3: Pull requests on the iPhone show their author and branch, as on the Mac.
- 2e9b2c2: The iPhone's stash list matches the Mac's: each stash shows its branch, and you long-press for its actions or swipe to apply or drop it.
- bc9ec99: Tables in the iPhone and iPad chat size their columns to fit, so every column shows instead of scrolling off screen.
- db3528d: Pairing a phone now asks to approve "Argus on iPhone" instead of "Argus Remote on iPhone".
- 9ab2f07: Reading a Linear issue that links Figma designs no longer disconnects the agent from Argus's tools; the designs are listed for the agent to open one at a time.
- efb1f4e: Imported project settings and values you set in Project Settings stay set, even when they match the repo's `.argus.json` and that file later changes.
- 96d84bf: The usage-limit card waits until it knows your other Claude accounts before showing, instead of briefly offering only other agents, and a long list of choices scrolls inside the card rather than running off the screen.
- 6a9ed91: The `@` file picker and `/` command menu float above the chat input on the Mac, over the chat and the start screen's title, instead of pushing the input and the chat around.
- 7b61279: ⌘S saves the file in the Mac's code editor again, and ⌥⌘S saves all of them. Both are in the File menu too.
- 5cd18e1: ⇧⌘F in the code view puts the cursor in the search field, so you can start typing straight away.
- 9fe63b1: The footer of a project's settings no longer shows as a black strip in dark mode.
- 433fa74: Saving in the Mac's code editor no longer gets stuck when the project's formatter hangs: after a few seconds the file saves without formatting.
- 89ec0d8: Tables in the Mac app's chat keep their last row inside the table's background.
- 6744736: Check for Updates now always uses the update channel chosen in Settings, so beta installs see new betas even when settings load late at launch.
- 19f5aff: An agent's MCP servers update when you switch its Claude account, instead of showing the servers of the account it ran on before.
- b834819: Button and menu titles no longer end in "…", so they read shorter and take less space.
- 00b0a84: `/implement-ticket`, the Verify option when starting from an issue and the Verify section in Project Settings are removed. A `verify` block left in a project's config is ignored.
- 3d21b61: Sessions in the sidebar and a project's session list show how many commits they are ahead of or behind their remote branch, like the project root does.
- 504e1c6: Scrolling the sidebar no longer freezes the app.
- 87fb2df: The slash-command list shows every matching command and scrolls, instead of stopping at eight.
- bf7a309: Starting an agent in the checkout of a project Argus hasn't opened yet now opens the project instead of failing.
- 5e1a98a: Pasting into a terminal no longer adds a stray `~` at the start or end of the pasted text.

## 0.74.0

### Minor Changes

- ca7e4a1: Sessions can run on Gemini CLI, Google Antigravity or Kiro: any agent that speaks the Agent Client Protocol gets chat, tool cards, plans, permission prompts, interrupts, model picking and token usage in Argus.
- 5e1c758: Automations can run once at a date and time you pick, then pause themselves, and a quick run can be set to run later instead of right away.
- c89d28c: Sessions can run on OpenAI's Codex CLI as well as Claude Code: pick Codex as the runner and its chat, tool cards, permission prompts, interrupts, models and token usage all work in Argus.
- 545b459: Sessions can run on the Cursor CLI, signed in with your Cursor account, with its chat, tool cards, permission prompts, plan mode, interrupts and models in Argus.
- d63f305: Leave comments on diff lines in the Git view or on your phone, then send them all to the agent as one review. A new Review button asks a fresh agent to review your changes before you commit.
- ed115ca: Duplicate an automation to get a paused copy you can adapt, for example for another project.
- eb8a174: Select an element in the Browser tab, or a view in the device inspector, and attach it to the chat: the agent gets its selector or view path, styles, bounds and a cropped screenshot.
- c0adae8: Sessions can run on Vercel's fx coding agent, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 6fbbf27: Sessions can run on xAI's Grok Build, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 8f8b20b: Projects moving over from Conductor can import their setup and run scripts into `.argus.json`, and Conductor's workspaces and their Claude chats show up as sessions.
- d0ff612: The Mac's start composer gets a Runner pill, so one agent can start on Codex, Gemini CLI or any other runner without changing your default. Picking a runner no longer carries over your default Claude model.
- 8260b86: Sessions can run on OpenCode, with its chat, tool cards, permission prompts, interrupts and models in Argus.
- 2369d1e: Quick Run now picks projects and signal sources the same way the automation editor does, with Select All, and starts from a Run Once button in the toolbar.
- e43d856: Runner pickers show a runner whose CLI isn't installed as unavailable, with how to install it, instead of letting an agent fail to start on it.
- be3c064: Ask a running agent a side question from its composer on the Mac, iPhone and web. It answers from a read-only copy of the agent's context without interrupting its turn or adding to its chat, and you can send an answer into the chat when it matters.
- b12f13a: After merging a session into its base branch, its session card offers to delete the session, on the Mac and the iPhone.
- bf5d0a0: Agents can watch their pull request: Argus checks it every two minutes and wakes the agent when a check fails, the checks pass, the branch conflicts, or someone comments, until the PR merges or closes. Turn it on or off from the session's pull request icon.

### Patch Changes

- 38de93d: Switching sessions while one is pulling, pushing or merging no longer shows the other session as busy too.
- 3209105: The iPhone's Account page now lays out like the Mac's: grouped rows for computers and devices, with requests to join at the top.
- a8a4979: On iPhone, picking projects for an automation or quick run shows folder icons, a count and Select All, as on the Mac.
- 65533c6: On iPhone, an automation shows its track record as the Mac does, and its run history as one list with each run's cost.
- 3e3aa88: The iPhone composer now matches the Mac's: one card with the model, effort and mode as inline menus beside a round send button, and the workspace and branch in a strip tucked underneath.
- 49f7e7f: A computer's page on iPhone and iPad now uses the Mac's grouped settings rows.
- 9baca16: The Devices list on iPhone and iPad shows which devices are running, their runtime, and how many are running in total, as the Mac does.
- ceeffb4: Home on iPhone and iPad shows projects as the same cards as on the Mac, in a grid on wider screens.
- 172a813: On iPhone, a run's figures, report and feedback are laid out as on the Mac.
- 8a04695: A session's details on iPhone and iPad offer Pull, Push and its pull request, as the Mac's context card does.
- 6d04403: A session that is still setting up shows the same progress card on iPhone as on the Mac, and one whose setup failed shows why front and centre.
- a3c91c9: Settings on iPhone and iPad now use the same grouped rows as Settings on the Mac, with a computer's device hosts showing their status at a glance.
- 1f0fe4b: On iPhone, a new session's composer sits centered under its title as on the Mac, and its settings wrap on narrow screens instead of being cut off.
- efaff14: On iPad and unfolded phones, the composer keeps a centered column like the Mac's instead of stretching across the window.
- a9d31fe: ⌘W in the Mac app closes the agent or tab in front again instead of the whole window.
- e232fe8: Opening an automation run's transcript after the run has finished brings its agent back, on the Mac and on the phone, instead of landing on an empty session.
- b41f229: Run history rows line up again: status badges and the Cancel and Delete buttons keep one width, so times, durations and costs form straight columns.

## 0.73.0

### Minor Changes

- 2b9047d: Starting an agent on iPhone and iPad works like the Mac: a `+` in a session's agent tabs opens a New agent tab with the composer in place, empty sessions show the composer straight away, and Home has a New Session button.
- d0e93e0: The web client is no longer served to browsers on your local network unless you turn on "Serve the web client on this network" in Remote Access settings, since that page travels unencrypted. The tunnel and Tailscale addresses keep serving it as before.
- 94746e7: Agents can now stop a dev server or other run they started, the same way Ctrl-C would, and the Stop button now reliably shuts down wrapped commands like `pnpm` → `turbo` → `vite` without leaving stray processes behind.
- db81540: The first time you turn on remote access, Argus for Mac explains what it opens up and asks you to confirm.
- 2114ce3: A session with an open pull request links to it in place of the "Merge into" button, on the Mac and on iPhone.
- 6a148c3: Hovering the sidebar's Usage button shows each account's current session limit, and hovering a project shows its path, branch, git state and how many sessions are working.

### Patch Changes

- 3a3067a: A new session whose worktree couldn't be created now shows as failed with the reason, instead of setting up forever.
- a1f8ece: Deleting or moving a session, or removing a project, now frees the memory its agents' conversations held.
- 5e5991a: Argus for Mac gives its background host more memory, so it is far less likely to crash and stop running agents after days of uptime.
- 479300e: Fixes a memory leak that made the Argus host crash after a few days of uptime: each warm or stopped agent left its tool connection open.
- b93948e: Opening an agent on iPhone or iPad shows that agent, rather than another one from its session.
- 7b6d04a: Runner log lines no longer show up as messages in the agent chat; they only appear when the agent crashes.
- b5e2153: Remote connections now ignore malformed messages from a host instead of failing on them.
- 6655b53: Remote access holds up better against floods of connection attempts.
- a1d22ce: Remote access no longer starts on a computer that can't encrypt its pairing keys, and an older unencrypted key file is encrypted the next time Argus starts.
- ee6bc6d: Remote access refuses browser connections from web pages other than the Argus web client.
- 855b0be: Remote access no longer opens a duplicate connection when a device sends its handshake twice.
- 9857d3c: Updates bundled libraries to versions with known security issues fixed.
- 0305c31: The iPhone app no longer shows "Couldn't reach this computer" after it has connected.
- 623926d: When Argus is stopped abruptly, its remote access tunnel now stops with it instead of being left running in the background.
- 5441ca5: A Cloudflare tunnel set up in an earlier version no longer exposes its connector token to other users on the same computer.
- 7965637: The web client now shows Mermaid diagrams as images, so nothing inside a diagram can run code in the page.

## 0.72.0

### Minor Changes

- 8cbb730: The update window in Argus for Mac shows what's new in the version it offers.
- f84b825: A session's hover card and details show its pull request number, which you can click to open the pull request on GitHub.
- 1bd1656: Sessions whose branch has a GitHub pull request now show the pull request icon in the session list, green when open, grey for a draft, purple once merged and red when closed. Needs the GitHub CLI signed in.

### Patch Changes

- 2ff10d1: Argus for Mac and the iPhone app now ask you to sign in again when your Argus account sign-in has ended, instead of showing "Signed in" with nothing syncing.
- 7c14f7e: If setting up your Argus account fails after you sign in, trying again finishes the setup instead of saying you're already signed in.
- f70ce86: The account row in the Settings sidebar keeps your email on one line instead of breaking it mid-word.
- c04a835: Signing in to your Argus account keeps the sign-in options on screen, with a spinner on the one you picked, instead of switching to a blank loading screen.
- 1b33440: Messages sent with a linked project show the project's chip in the chat bubble again on the Mac and iPhone apps.
- 8ee6fdd: Every attached image in the Mac app's chat input can now be removed with its close button, not just the last one.
- 08c75b4: Code blocks in Argus for Mac now show every line while a reply streams in, instead of going blank after the first long line.
- aeed076: Argus for Mac adds this Mac to your Argus account as soon as its host is running, instead of showing a connection error when you sign in before it has started.
- a8ee841: In narrow Mac app windows, the session details card now stays folded so it no longer covers the start of the chat.
- 63efde0: The Submit and Cancel buttons on an agent's question now span the full width of the card.
- Updated dependencies [7772de5]
  - @argus/peacock@0.29.0

## 0.71.0

### Minor Changes

- 5c3c0a9: Lost every device and computer that could approve a new one? The iPhone and Mac apps can now reset your Argus account after you confirm a code sent to your email. Devices still on the old account say it was reset and ask to join again.
- 92aaf83: When your Argus account is reset from a new device, each computer notices, stops letting in the account's old devices, and asks to be linked again from its own settings, menu bar or terminal.
- 509e1c1: Worktrees Claude Code makes itself, under the project's `.claude/worktrees`, now show up as sessions.
- 990b88b: Worktrees made outside Argus now get a readable session name, and offer to run the project's setup they never got.
- afbd045: An automation can be pinned to one of your Claude accounts, so it always runs with that account's tools and never moves to another one when a plan limit is hit.
- 979daa5: Saving agent chats to project history is now a switch in Settings → Agents instead of a per-project setting, and turning it off also stops importing Claude Code chats.
- 45352c1: Agents and every subagent they spawn now learn to use conductor for all simulator, emulator and browser work, including gestures like long-press and rotation. Turning off Device control in Tools leaves the guide out.
- 7d5f464: The Mac app's session card can switch the checkout to another local branch from the branch row's menu.
- dc9e66c: The session card in the Mac app can merge a session into its base branch, keeping or squashing its commits.
- 4966b36: The session card in the Mac app offers Pull when the branch is behind its remote.
- e26c0bb: Design compare now works with a single component, not just a whole screen: it finds the component on the device's screen and compares only that area, and tells you when the component isn't on screen.
- 050efc2: Once Argus for Mac is released, the desktop app updates into it in place, without a new download, and only after your paired devices and MCP sign-ins have moved to the format both apps read.
- f018d4e: The iPhone app can now Always Allow a permission for the rest of the session, and every prompt says what it's asking for.
- 7770b34: The iPhone app opens `argus://` links, landing on the same agent, session, proposal or issue the desktop would, or the closest screen it has.
- 1ab847e: On iPhone, an automation's projects and signal sources are switched on in place, and its autonomy, runner and model are picked from a menu instead of a separate sheet.
- f5ab438: Branches on the phone have a long-press menu and swipe actions, a new-branch sheet that picks what to start from, and the branch screen groups its actions in menus.
- 00f04c6: The iOS app folds each turn's tool calls into one line that says how long the agent worked, like the Mac app. Tap it to see the work.
- 2eecc38: Search a project's saved chats from your phone and delete the ones you no longer need. Resuming a saved chat picks up on the same runner it ran on.
- c76fea0: The phone's commit composer has separate summary and description fields, shows who the commit is authored as, and can sign off or sign the commit.
- 6e8cc4c: The phone's composer now works like the Mac's: built-in slash commands with argument hints, `/plan` and `/model` handled on the spot, the full effort range including Ultracode and Default, images sent without needless re-compression, and linked projects that leave out the current one.
- f8c6a3b: The iPhone's @ menu now follows the cursor, lists folders alongside files, and can link a whole folder, as on the Mac. Tapping a suggested reply puts it in the message field ready to edit.
- 99d43b4: Describing an automation on iPhone shows the draft right below for review, with Regenerate and Create, instead of opening the full editor.
- f24c756: The phone's tabs now follow the Mac: Home, Inbox, Agents, Automations and More, with badges for decisions waiting and unseen notifications. Home shows plan limits, what needs you, each project's activity and recent runs, with the computer switcher at the top.
- 086f780: The phone's image viewer can copy an image or share it, including saving it to Photos.
- 6732bc2: The phone's inbox now shows the same groups as the Mac: new reports, work Argus is on, failed runs to look at, and proposals Argus cleared.
- acf96e5: New reports in the phone's inbox and run lists show the first line of the report, like the Mac.
- c239b24: Adding or re-signing a Claude account on the phone happens right in the accounts list, including pasting the sign-in code.
- 0564527: Starting an agent from a Linear issue on the phone opens the composer straight away, with the project picked in its footer.
- 48d8102: Long-press a message on your phone to copy it, edit one of yours and rewind the chat to it, or fork the chat from there into a new session or agent.
- 87e2664: The phone's Notifications list tells errors from warnings, lets you swipe one away, and folds a repeated failure into one entry, as the Mac now does too.
- dc82689: Opening a pull request from the phone now starts the description from the repo's template, can have Claude fill it in, pushes the branch for you, and ends with links to open or copy the new pull request.
- c5c4f2f: Changes on the iPhone and iPad list the changed files, and each one opens its own diff.
- db3a7c9: The iOS app groups pull requests the way the Mac app does, with what needs your review first, and labels why each one is in your list.
- 50ff2c5: Quick Run on iPhone matches the Mac: write a playbook, switch on the projects it may read, press Run once, and see your past quick runs on the same page.
- 78838c1: On iPhone and iPad a project now lists its sessions, one row each, and a session opens on its own screen with its agents as tabs and its changes, terminals, branches and chats in a details sheet. The iPad sidebar lists sessions like the Mac's, and untitled agents read "New agent".
- 7fd6e78: Settings on the iPhone and iPad is now a short list of pages, grouped into this device, the connected computer and your computers, with the Mac's colour scheme and theme cards under Appearance. Warnings & errors is now called Notifications.
- 14e7cae: Proposal cards in the phone's inbox can start with a note or ask for a revision, and look the same as on the Mac.
- 68efff5: Starting an agent from the phone can now attach photos, pick an effort level and link other projects, and a new worktree starts from the same base branch the Mac would pick.
- 1f44fb5: On iPhone and iPad, a new agent starts from the chat composer, as on the Mac: write the prompt with `/` commands, `@` mentions and images, pick model, effort and mode from the same chips as a chat, and choose where it works from the strip below.
- c2c0a70: On iPad, a session's details, changes, files, terminals and device open in a resizable side panel beside the chat, as on the Mac. The open session, agent tab and panel survive a rotation or a Split View resize.
- 3292c68: Argus for Mac opens `argus://` links.
- 6ae4ecc: Searching Recent Chats in the Mac app now matches what was said in each chat, not just its title, and shows the matching lines.
- d4a6974: In the Mac app, drag a session's agent tabs to reorder them; the order is remembered.
- fa54eac: Pin a chat from its tab's menu or from chat history on the desktop; pinned tabs and chats show a pin.
- 019e4c1: Pin a chat from the phone: long-press its tab, use Session details, or the pin on a saved chat. Pinned tabs and chats show a pin.
- f109857: Pin a chat in the Mac app from its tab's menu or from Recent Chats; pinned tabs and chats show a pin.
- 4e434cb: Pinned chats come back on their own when Argus restarts, on the same conversation, model, mode and effort.
- e499e1b: The Mac app's start composer can switch the current checkout to another local branch from its branch pill.
- f9afd84: In the browser at houwert.dev/argus/app, the Account screen now lists your devices and computers so you can rename or remove any of them, and you can delete your whole account.
- a85f8d8: The web client catches up on chat: start an agent from any session in the current checkout, a new worktree or an existing branch, with its model, mode, effort, images and linked projects. Each turn's work folds into a "Worked for…" line, messages can be copied, edited or forked, agents pinned, and a session's recent chats searched, resumed or deleted. Agents show their MCP servers, a chat stuck on a spent limit offers your other accounts, and project and session lists update as they change on your computer.
- 52a559a: The web client opens Figma links in a design viewer with the frame's layers, comments and pages. From a session you can compare the design with a running simulator or emulator.
- 34e7d52: The web client lists the computer's device hosts and can start and end EAS Simulator sessions, shows a session's browser live, and shows which integrations are connected in Settings.
- fd132c4: The web client can browse a session's files: open any file read-only with syntax highlighting, find files by name with Cmd/Ctrl+P, search across the worktree with Cmd/Ctrl+Shift+F, and open one changed file's diff from Changes. It also shows a session's terminals live, read-only.
- 47926ff: The web client now has the inbox and automations: decide on proposals, edit automations and their memories, read runs and give feedback, start a quick run, and describe a new automation in a sentence.
- c111edd: The web client shows your Linear issues as a board or list with Linear's filters, opens an issue in full to change its status and priority or comment, and starts agents on issues in the project you pick.
- 880fe3e: The web client now looks like Argus for Mac: a sidebar with your projects and sessions, a toolbar with where you are, agent tabs, the session card with its branch, push and changes, a side panel for devices, terminals and changes, and the same black-and-white theme. Narrow windows get a drawer and a sheet instead.
- 93dabb3: The browser client can now ship work: commit with a description, sign-off or signature, push, merge into the base branch and open pull requests from a session's changes. It also lists and manages branches, compares them, applies stashes, and shows your pull requests with their checks and conversation, where you can comment and merge.
- c7502b9: The web client asks once how much anonymous usage data to share, with the same two choices as the phone, and lets you change it under Settings → Privacy. Prompts, names and paths are never sent.
- c7a2026: Every screen in the web client has its own address, so back and forward, reloading and sharing a link all land on the same chat, changes or device. In the hosted app the address also names the computer, and a pairing link fills in the pairing code for you.
- 9654592: The browser client now shows plan limits and usage, manages Claude accounts (including signing one in and picking the account a session runs as), has settings pages for this browser and the connected computer, and keeps a list of warnings and errors with an unseen count.

### Patch Changes

- 757c166: Run results read as words ("Succeeded", "Skipped"), and the iPhone lists automations before their runs, with when each last ran and a swipe to run it now.
- 503e59d: Automation schedules read in words for more shapes, such as "09:00 Mondays" or "hourly at :30", instead of the raw cron.
- 8a9d91b: The Mac app's automation editor lists projects and signal sources as tidy rows, each with a count of what's selected.
- 9d9cc6d: Links to files and web pages in a chat on the phone and the Mac are underlined, so they stand out from the text around them.
- a97a5e0: Comparing two branches lists the commits only each side has again, instead of showing none.
- 2e0e9df: The composer's send button is now easier to see while it's disabled.
- 94c536b: Links to describe an automation open the describe screen instead of an empty automation.
- 1c00f51: The "Describe It" toolbar button on the Mac Automations screen no longer looks cut off.
- a3951d2: When someone else is driving a device, the screen stays fully visible with a small notice to take control, so huddle guests can watch a demo instead of a blurred picture.
- c57788e: The project-level agent prompt setting is gone; put project conventions in the repo's `CLAUDE.md` instead.
- a89b37f: The desktop app's diff toolbar and its Working copy view, Diff layout and Ignore whitespace settings are gone; they never changed the file list or the diff. The Mac app keeps its own.
- e567037: The Conventional Commits picker and Default pull strategy settings are gone; pulling now follows the repository's own git config.
- 76d0274: The minimum Argus version project setting and its out-of-date warning on the project home screen are gone.
- 4c53d4f: The preferred pull request template project setting is gone: Argus now always uses the repo's own GitHub pull request templates.
- 0d79b7c: Project Settings no longer has its own MCP servers list: share servers with your team through a `.mcp.json` in the repo, or add personal ones under Settings → MCP servers.
- 8025c19: The Target platforms project setting is gone: Argus now works out which simulators, emulators and browsers a project uses on its own.
- 40f4a3d: The Word diff toggle and the Highlight word-level changes setting are gone; they never changed how diffs looked.
- 93c7716: The working copy's View options menu and its show ignored, assume-unchanged and unmodified files settings are gone; they never changed the file list.
- 2d3aabf: A phone paired with a computer on its very first run now connects straight away, instead of reporting the computer unreachable until Argus restarts.
- 1473ad0: Argus now describes itself as an agentic IDE for front-end development rather than mobile only.
- 7d73074: The phone keeps its connection to the computer alive while idle and notices a dropped one sooner after coming back to the foreground.
- 70f3094: Huddle chat in the Mac app now opens as a side panel tab instead of a column the panel's menu could cover.
- d7e9454: Huddle guests on a wide screen now see the room chat in its own column beside the device, and a hidden chat reopens when someone else writes.
- 04b28d1: The iPhone and iPad sign-in screen uses one button size throughout, and "Pair with a QR code instead" now looks like a button.
- 49b7e79: The iPhone's agents list shows its counts as a subtitle and marks each agent row as opening it.
- 12e948b: The image attach menu on the iPhone points at the button that opened it.
- 4f309e9: On the phone, each automation's status dot shows how its latest run went.
- fd232e9: Empty screens on the iPhone and iPad sit centred instead of in a list row, and an empty project offers a Start agent button.
- ca99117: The iPhone's Changes screen says its file count is uncommitted work, and the branch it lands into reads in the normal font.
- 46cbf57: The phone's Changes screen now lists new, untracked files alongside the edited ones.
- 47aa1e0: Links in a chat on your phone are tappable: web addresses everywhere, and files you mention with @ in your own messages.
- 209ba88: An error on the iPhone's Claude Accounts screen shows once, not twice.
- 2f8e02f: The phone composer's model, effort, mode and project chips wrap onto another line instead of running off the screen, in the same order as on the Mac.
- 5d7c1e2: On iPhone and iPad, the computer switcher stays visible while its menu is open instead of going blank.
- 883f8f7: Computers on the iPhone and iPad is a plain list: tap a computer to connect, or its info button for details.
- f65e9f1: The iPhone app connects to your computer in about a second instead of waiting up to eight.
- 1e36f53: The iPhone and iPad app calls itself Argus, says what a computer lets it do in plain words, and points to Settings → Remote on the computer when it needs more access.
- c67ab0d: The iPhone and iPad app uses the same icons as Argus for Mac for each screen, including a proper pull request icon.
- 76149c0: The phone keeps trying to show a device that has only just booted, instead of giving up on the first refusal.
- a6fd1e4: The iPhone's device list groups devices by the Mac they run on, marks streaming ones "Live", and leaves out the simulator the app itself runs in.
- c9727a7: Disabled buttons on the iPhone and iPad stay legible, so you can still read what they will do.
- 80b7c82: More of the iPhone app follows your text size, and a run's buttons wrap instead of squeezing their labels.
- 83763ec: The iPhone and iPad app now follows your text size setting everywhere, not just in system lists.
- ff463da: Empty lists on the iPhone and iPad keep their grey background instead of turning white.
- 2f76360: On the iPhone, file search lists hits compactly under a clear header per file, and quick open highlights changed files instead of greying them out.
- 05f8895: On the phone, forking a chat into a new agent or resuming a stopped one opens it as a tab in the same session, in front and scrolled into view, rather than showing the original agent again.
- 6d37c88: Icon buttons on the iPhone and iPad are easier to tap.
- 4ccdccb: Proposal cards in the iPhone inbox no longer sit framed inside a second card, and their links match the card's text size.
- e306a11: The iPhone's Issues screen keeps the grouped background and only shows search once Linear is connected.
- 6015669: The phone's jump-to-latest button in a chat only shows once you've scrolled up.
- 5680406: On a phone, the Changes screen's commit row no longer squeezes the Commit all button into a narrow column.
- f50abea: At the largest text sizes on the iPhone, project badges, change counts, status pills and the computer card no longer break mid-word.
- 670fe40: An Argus link opened on the phone right after launch now lands on its session or device instead of the projects list.
- 0bd5016: The iOS app no longer shows an empty bubble for a message that only links projects.
- 602ebca: Starting an agent in a new worktree from the iPhone or iPad opens its session instead of leaving you on the project list.
- 1842e66: On iPhone and iPad, opening an agent from a list, a notification or a link now shows that agent instead of the tab its session last had in front.
- 7d53df0: The phone's composer now shows Ask and Accept edits correctly instead of reading every agent started in those modes as Auto.
- f1f6c62: On the phone, a pull request's Merge button shows the strategy you used last, with the others a tap away in its menu.
- 17ba304: The phone shows a project's coloured badge wherever it names the project: recent agents, the Agents list, a project's title and a proposal, as on the Mac.
- 7dccc57: On the phone, a proposal card's more button stays on the same line as its other buttons.
- 20fcd97: On the phone, the note for starting, revising, finishing or dismissing a proposal is typed right in the card instead of a separate sheet.
- 51035eb: The note sheet behind a proposal's decisions on the phone has a one-word confirm button, so its title no longer crowds the bar.
- d2909ec: Renaming a session or its branch on the iPhone can't be saved empty, and the branch rename says spaces become hyphens.
- ea2cc0d: A stopped agent on the phone now offers to resume its conversation in a new agent, instead of only saying it can't take messages.
- 976be14: Section headers on the iPhone and iPad are consistently in sentence case, and no longer repeat the screen's title on Automations and Devices.
- b40cfba: The iOS app lists sessions and agents in the same order as the Mac app, says "Setting up…" or "Setup failed" instead of a raw status, and uses the same status words everywhere.
- 6b7723f: A short chat opened on the iPhone or iPad starts at the top instead of below a blank gap.
- e06a980: Leaving or refreshing a screen mid-load no longer shows a cancellation error.
- 7ec957b: The iPhone's new-agent sheet shows runner, model, effort and permission mode as picker rows, and opens only as tall as it needs.
- cb27341: On the phone, an agent you shut down keeps its tab, with Resume, until you close the tab or leave the session.
- e40ab6c: Segmented choices on the iPhone, such as Changes' base-branch and uncommitted views, use the standard iOS segmented control.
- 82ce44a: On the iPhone and iPad, captions and placeholders are easier to read, and disabled buttons grey out instead of fading away.
- 995ed2a: Screen titles on the iPhone use title case throughout, as Argus for Mac does ("Pull Requests", "Claude Accounts", "New Agent").
- 81a0e51: On a phone, error messages appear above the tab bar instead of behind it.
- 3cea2be: Your messages in an iPhone transcript sit in a quiet bubble without the heavy outline, as on the Mac.
- d7e9eb3: On the iPad, a notification or link that opens a chat from another section now lands on the chat instead of that section's start screen.
- f59fe21: On the iPad, opening a session from a link or the sidebar shows it straight away instead of stopping at its project or the home screen.
- 476f09f: On an iPad too narrow for the sidebar, a chat and the session side panel together (an 11-inch in portrait), opening the panel hides the sidebar and closing it brings it back, so the chat keeps its room.
- b29f76b: On an iPad, screens keep a readable width instead of stretching cards and forms edge to edge.
- 4cba2b3: On iPad, opening an agent from a link or notification highlights its session in the sidebar, and a session's age no longer wraps in its row.
- 6750003: The iPad sidebar marks each project with its coloured badge, as Argus for Mac does.
- 07fcc8d: On iPad, picking another session of the same project in the sidebar opens it instead of dropping back to the project.
- ea601bc: The selected session in the iPad sidebar stays readable after the sidebar is hidden and shown again, when its highlight turns grey.
- b699516: The selected session and section in the iPad sidebar stay readable in light and dark mode.
- 1f96132: VoiceOver now reads each agent's status in the iPad sidebar.
- fd1e7e2: The "Usage limit reached" card now disappears once the chat's own account has usage again, instead of lingering until the next message.
- de7b70c: On iPhone and iPad, lists like Pull Requests, Inbox, Automations and Devices show that they're loading instead of saying there's nothing there, and a list that fails to load says why with a way to retry.
- 0b39ca3: A `.argus.local.json` no longer turns off the team's single runtime or chat history settings unless it sets them itself.
- f3c8d1b: Messages with a long pasted log now send instead of failing with "invalid params for agents.send".
- c72dc97: In Argus for Mac, agents started while the Agents screen is open now appear on it right away.
- e78366c: The Agents screen in Argus for Mac gives each agent's name the whole column instead of squeezing it next to a cut-off id.
- cb4547d: Code blocks in the Mac app's chat are coloured by the same highlighter as the editor and the phone, so they read the same everywhere.
- 9ef604e: Signing in a Claude account on the Mac no longer shows a stray "Sign in opened on your computer" error.
- f2aaebb: The device view in the Mac app no longer surrounds a device's screen with a black area; the space blends into the panel instead.
- 5eb0100: Find References results in the Mac app stay put instead of being replaced by a text search for the symbol a moment later.
- 2806684: Hide LFS banners in the Mac app's git settings now hides the missing git-lfs banner above the changes list.
- ccfa631: The Mac app opens on your Launch screen instead of the last screen you had open.
- 7cdd8bf: The Mac app's `@` file picker can link absolute and home paths anywhere on the Mac, not just inside your projects.
- 23f2702: A message queued in the Mac app shows up in the queue right away, marked as sending, instead of appearing only once the agent has it.
- 879bf0f: The Mac app's "Rewrite the Playbook" sheet is now a compact native sheet that grows to show the rewrite, with Rewrite and Apply as its primary actions.
- 77de2fa: Secondary buttons in the Mac app no longer look disabled in the default color theme.
- e78366c: The account row at the top of Settings in Argus for Mac no longer cuts off its text: signed out it reads "Argus account, Not signed in", and a long name or email wraps to a second line.
- c72dc97: Argus for Mac's Settings window now has a light background in light mode.
- 9c47c81: Clicking outside a dialog in the Mac app now closes it.
- e78366c: The Agents, Runtimes and Automations screens in Argus for Mac no longer fill the space below their last row with empty striped rows.
- 2288632: Buttons in the Mac app's side panel show the pointing hand again instead of a text cursor when a terminal tab is open in the background.
- 67d85e6: Messages in the Mac app's chat no longer show cut off or overlapping the next message after you send one or resize the window.
- 4bc1a48: Images you attach to a message in the Mac app line up with the message on the right instead of sitting in the middle of the chat.
- 69ac691: Long dropdowns in the Mac app, like the composer's branch switcher, now scroll instead of running off the screen.
- bbbc16e: There is now one Default model setting, under LLM, and the new-agent picker starts on it. A model picked in the old Agents setting carries over when none is set there.
- 27839e1: VoiceOver can copy, edit and fork a chat message from its actions on the phone.
- 29ae34e: Pushing a repository's default branch no longer offers to create a pull request.
- 465d6d3: Several untitled agents in one session now read "New agent", "New agent 2" and so on, on the phone and the Mac.
- abd055b: Plan limits on the phone no longer fail with "didn't answer in time" while the computer is still checking them.
- 6bf0617: Saving Project Settings no longer copies your `.argus.local.json` overrides into `.argus.json` or drops settings the dialog doesn't show.
- 2de7fb0: An inbox proposal's confidence, project and automation badges sit together under its title instead of spreading across a wide card.
- 2fdfb84: Push now works from a project's main checkout when it's on a feature branch, instead of failing with "Cannot push a project_root session".
- 6cb0210: Sharing an agent without an account no longer fails when a fresh public link takes a moment to come online.
- babfa10: Background refreshes no longer fill Notifications with "Not connected to a computer" errors while the app is reconnecting.
- b31e7bd: README files show the Markdown file icon instead of an info badge.
- 2506ff6: Resumed and forked chats keep the model, permission mode and effort they ran with instead of starting on the default model.
- 08ab8aa: Editing an earlier message from the phone or the Mac app drops the replaced messages at once, instead of leaving them on screen until the chat is reopened.
- 921b956: Section headings in the inbox no longer lose their first letter.
- 67b7a3d: The Mac and the phone now word account devices, autonomy levels and decided proposals the same way: a host shows as a "Mac computer", and a proposal you started shows the note you started it with.
- 7e5f271: Chats started with only an image are no longer titled from the placeholder text; they take their title from the first message you type.
- 78ba91b: The new agent heading has its space back between "in" and the project name.
- 052e786: Starting an agent offers a model and effort right away, even before any agent has run since the computer restarted.
- b13b170: Message actions in the Mac app's chat only appear when the pointer is over the message, not the empty space beside it.
- 53bc66e: Warnings that repeat now fold into one entry with a count, removing a Claude account asks first, and the theme setting shows a preview of each colour scheme.
- c298f45: Plan limit bars fill up with what you have used again, so a full bar means the limit is spent.
- 903769c: The web client's connection status is a small dot again instead of a bar stretched across the row.
- 421e0f5: In the web client, opening a design or issue while Figma or Linear isn't connected no longer adds a warning to Warnings & errors; the screen already says so.
- 748ad74: The web client keeps its connection to the computer alive while idle, notices a dropped one as soon as the tab comes back, and catches up on chats and queues after reconnecting. Background refreshes no longer report errors while it reconnects.
- 53ec605: Computers and devices now refuse a new device or computer approved from a browser, so a tampered web page can't add anyone to your account.
- d4547e3: The web client no longer offers Trusted mode, which the computer always refused from a browser. An agent started in Trusted mode still shows it.
- 391d512: The web app's sign-in page is redesigned and follows your theme: readable buttons, visible Apple and GitHub logos, and a progress guide from signing in to opening a computer.
- 4995b33: The browser client is styled again; a stray rule had switched off most of its layout.
- c615e6b: A turn's "Worked for" time now includes the agents it ran in the background, and keeps counting while they are still running.
- 6eed7c6: New worktrees are named after their first prompt instead of an unrelated made-up title.
- Updated dependencies [a3951d2]
- Updated dependencies [1473ad0]
- Updated dependencies [f9afd84]
- Updated dependencies [b900bdb]
- Updated dependencies [a12de34]
- Updated dependencies [cbf496c]
- Updated dependencies [8aead07]
- Updated dependencies [c07cb00]
- Updated dependencies [42b417f]
- Updated dependencies [06a0a7b]
- Updated dependencies [86b5d1c]
- Updated dependencies [6b31231]
- Updated dependencies [86b5d1c]
- Updated dependencies [921b956]
- Updated dependencies [53bc66e]
  - @argus/peacock@0.28.0

## 0.70.0

### Minor Changes

- eb319bc: The session card on the Mac and the agent screen on iOS show the agent's MCP servers and whether each one connected, along with the Claude account it runs as.
- e2df032: Agents and commands Claude starts in the background now show that they are still running, with a live timer, and how long they took once they finish. The turn summary on the Mac also says how many are still running.
- d57839f: Switching the Claude account in a chat now moves the running conversation onto the new account. A busy agent switches as soon as its current turn ends.
- ec21488: The design viewer in the Mac and iOS apps lets you select layers: click one on the frame or in the layer tree to outline it, see its position, size, fill, font and text, and fold groups in the tree.
- 3ac31a4: When a chat hits your Claude plan's usage limit, it now offers your other signed-in accounts that still have usage left, so you can continue on one of them with a click. Argus never switches accounts on its own.
- 8470213: Right-click an agent tab in the Mac app to rename it, copy its ID, stop it, reveal its session in Finder, or close it, the others, those to either side, the idle ones or all of them.
- 7dc99f4: The Mac app's new-agent composer lets you start in the current checkout or a new worktree off a base branch, shows the branch and its open pull request, lets you switch project from the title, and its model pill names the model it will run.
- 2b1182f: Resting the pointer on a session in the Mac sidebar shows a card with its branch, changes, upstream state and agent activity.
- 61d8ed4: Starting an agent from the Mac app or your phone is as instant as on the desktop: Argus keeps an agent warmed up for the session you're looking at, on whichever device you're looking from.
- 7746acf: Settings has a Warm agents option: keep none, one or two agents started for the sessions you're looking at, trading memory for instant starts.

### Patch Changes

- 9d18850: On the Mac, "Attached to" moves out of the toolbar into a small link icon at the foot of the sidebar.
- 1dfceb5: Figma links to a branch now open the branch's version of the frame instead of the main file's.
- 1d9d12e: The "Attached to" badge in the Mac toolbar no longer sits inside a second background.
- d56e256: The Mac app and phone no longer show the desktop window's background spare agent as an empty chat, so a prompt typed there can't vanish.
- 73c26cd: The Issues toolbar on the Mac draws its scope and layout switches without a doubled background, and you pick the project when you start an agent on an issue instead of in the toolbar.
- e96f9b7: ⌘W in the Mac app no longer closes the whole window when there is no agent or tab left to close.
- 0a2a454: The Mac app now asks before ⌘W closes an agent tab, since closing it stops the agent.
- b2f9513: A new agent's tab in the Mac app no longer disappears when you start another agent.
- 96cfc9e: The Mac app no longer cuts off the agent's working indicator, or a queued first message, at the foot of a new chat.
- db19fdc: Toggling a linked project, or any option that keeps its menu open, no longer freezes the Mac app.
- 1ae2d52: The plan review buttons sit in a single row, and stack into a column only when there isn't room.
- 0d75df5: Approving a plan in a new session starts that session and its agent again, instead of only opening the project with the plan filled in.
- 0125d4a: The full plan view on the Mac opens at a readable size instead of a narrow strip.
- 4183fbc: The running indicator in a project's sidebar header sits next to its branch name again.
- a9fdcdf: The agent status dot no longer bounces around while the agent is working or waiting for permission.
- 625cb98: The Add Project sheet on the Mac opens tall enough to review the suggested project setup without cramped scrolling.
- a50b5f2: A chat started in the Mac app from an empty agent tab the desktop window had warmed up is now saved to Recent Chats, and is no longer stopped when the desktop window navigates away.
- Updated dependencies [e2df032]
  - @argus/peacock@0.27.0

## 0.69.0

### Minor Changes

- a7fd4d3: Name each iPhone, Mac and computer in its settings (or with `account set name` in `argus-host`). It joins your Argus account under that name, changing it renames it on the account, and a rename from another device shows up in the setting too.
- a7fd4d3: The desktop app has a new Account screen in Settings: link this computer with a code, see every computer on your account with online status, attach to them from Hosts without pairing, and approve other computers joining.
- a7fd4d3: The desktop app can approve a phone or Mac that signs in to your account after comparing a six-digit code, lists the devices on your account, and can rename or remove them. A device removed from your phone is disconnected from every computer it's connected to right away.
- a7fd4d3: A second iPhone that signs in to your account now asks to join and gets in once you approve it from a device already on the account, after both show the same six-digit code. Settings → Account lists your devices, lets you rename or remove them, and a prompt appears when one is waiting to join.
- a7fd4d3: The Mac app can join an account that already has devices by approval, approve phones and other Macs that sign in, and list, rename and remove the devices on your account.
- a7fd4d3: Sign in to your Argus account on the iPhone app with Apple, GitHub or an emailed code. Computers on your account show up with their current addresses and online status, and connect without scanning a QR code; add one by typing the code it shows.
- a7fd4d3: Computers can now join an Argus account: link a desktop or a headless host with a short code, and the devices signed in to your account find it at its current address without scanning a pairing code.
- a7fd4d3: Argus for Mac has an Argus Account section in Settings: signing in puts this Mac's host on your account with no code, lists every host on the account in Hosts without pairing, and adds other computers by their code.
- a7fd4d3: Computers linked to your Argus account now get their own tunnel, so your devices reach them from anywhere with nothing to set up, and Tailscale connects directly when both ends are on your tailnet. The Cloudflare quick tunnel, named tunnel and Tailscale Funnel settings are gone; a tunnel you had set up keeps running until the new one replaces it.
- a7fd4d3: Every host list in the desktop app and the Mac app's machines menu now shows whether a computer on your account is online, or when it was last seen.
- a7fd4d3: Settings on iPhone and iPad now open with your Argus account: your picture, name and email, or a sign-in card when you are signed out.
- a7fd4d3: The Mac app's Settings show who is signed in to Argus at the top of the list, with your picture, name and email.
- a7fd4d3: Computers on your Argus account can send notifications to every phone on it, even one that has never opened that computer. They stay end-to-end encrypted, and a computer removed from the account can no longer reach your phone.
- a7fd4d3: The iPhone app gets notifications from every computer on your Argus account, prompts you when a new device asks to join, and picks up removals without being opened.
- a7fd4d3: Sign in at houwert.dev/argus/app to use Argus from any browser: approve it once from your iPhone or Mac, then open any computer on your account through its tunnel.
- a7fd4d3: Watching an iOS simulator from your phone or another Mac now adapts the video to the connection, lowering quality smoothly on a slow link instead of stuttering, while the picture on the host stays full quality.
- a7fd4d3: Chats you ran with the Claude Code CLI in a project's folder — in a terminal or another app — now show up in that project's chat history, marked Imported, and can be resumed in Argus. Turn it off or import right away in Settings → Agents.
- a7fd4d3: Add the projects you've used the Claude Code CLI in all at once with Import from Claude Code, next to Add repository. Busy, recently used ones are picked for you, and their chats come along into history.
- a7fd4d3: Pick a colour theme — Amber, Grove, Ocean, Ember, Iris or Rose — in Settings → Appearance. Each tints the accent and backgrounds in both light and dark, on the desktop, the Mac app and the phone.
- a7fd4d3: The runtime panel's Design mode shows how much of the screen differs from the design, with a heatmap next to the slider and side-by-side views.
- a7fd4d3: Figma links in issues and design chips in the start composer open in the design viewer; what you'd typed in the composer is still there when you come back.
- a7fd4d3: Agents now build UI against the Figma design in a loop: the session's frames are saved in its worktree, agents can export the frame's icons, and a new compare tool diffs the running simulator against the design at the same pixel size. Pull requests link the ticket and design, and the Linear comment shows the design next to the implementation.
- a7fd4d3: The iPhone app opens Figma frames in a design viewer with their layers, comments and pages. Figma links in issues open there, sessions show their issue and designs, and a session's design can be compared against a running simulator.
- a7fd4d3: The Mac app opens Figma frames in a design viewer with their layers, comments and pages, and compares them against the session's simulator. The session's context card lists its issue and design frames, and Figma links in issues open in the viewer.
- a7fd4d3: Figma frames open in a design viewer inside Argus: zoom and pan the frame, read its layers and designer comments, move between the file's frames, and — from a session — see whether the design changed and compare it against the simulator.
- a7fd4d3: The phone app lists EAS Simulator hosts with their running sessions, and with control access can start a billed session (after confirming the cost) or end one from the device screen.
- a7fd4d3: Argus for Mac can add, edit and check EAS Simulator hosts under Settings → Tools, and waits for a slow simulator boot instead of timing out after 30 seconds.
- a7fd4d3: Add EAS Simulator hosts: stream and drive iOS simulators in Expo's cloud alongside your local and SSH devices. Each opened device is a billed session with run, idle and concurrency limits, stopped when you close it, remove the host or quit Argus.
- a7fd4d3: Argus Server updates to the new native Argus Server from its menu bar: pick **Install New Argus Server** (or let it install when idle) and it swaps itself for the native app, keeping your devices, sessions and account.
- a7fd4d3: Connect Figma in Settings → Integrations and give agents the designs to match: paste a frame link into the start composer, or let a Linear issue bring its own. Agents can read frames, layers and designer comments, and the runtime panel's new Design mode compares a frame with the running app.
- a7fd4d3: Sign in to Figma through the browser from Settings → Integrations, instead of pasting a personal access token that expires.
- a7fd4d3: When an agent finishes, Argus suggests replies based on its last message. Pick one above the chat input, or press Tab, to fill it in — on the desktop, the web and the iPhone. Turn it off under Settings → Agents.
- a7fd4d3: The Home screen shows how much of your Claude plan limits is left at the top, and opens the Usage screen when clicked. The Active agents and Devices sections are gone from Home.
- a7fd4d3: On the phone, starting an agent now asks what it should do and where it runs — this session, a new worktree, or an existing branch — in one sheet, and a new worktree keeps the model and permission mode you picked.
- a7fd4d3: Filter the Issues board like in Linear: team, status, assignee, creator, priority, estimate, labels, due and other dates, project, cycle (including Current cycle), pull requests and text, each switchable between is and is not.
- a7fd4d3: The issue board uses Linear's own status and label colors, opens on every status that has open issues, and lists all of your teams' statuses under hidden columns.
- a7fd4d3: Filter your Linear issues on iPhone by team, status, assignee, priority, labels, cycle, text and more.
- a7fd4d3: Filter the Mac app's Issues board and list like in Linear, with the same fields as the desktop, including Current cycle.
- a7fd4d3: Change an issue's status or priority from a menu you can search and pick from by number (`S` / `P` open it). Hovering shows how long the issue spent in each status.
- a7fd4d3: Search every issue in your Linear workspace from the Issues screen in the Mac app (⌘F) and on iPhone, not just the ones assigned to, created by or subscribed to by you.
- a7fd4d3: Search every issue in your Linear workspace from the Issues screen, not just the ones assigned to, created by or followed by you.
- a7fd4d3: File a Linear bug straight from the simulator or emulator, with a screenshot and the device attached, and optionally hand it to a new agent right away.
- a7fd4d3: Videos and images attached to Linear issues play and show inline in the issue, instead of as links you have to open in Linear.
- a7fd4d3: Connect Linear in Settings → Integrations with a personal API key. Argus keeps the sign-in itself, so it no longer depends on an MCP login staying alive.
- a7fd4d3: The iPhone app's Linear issues show the same cards as the desktop, switch between Assigned, Created and Subscribed, and open into a full issue view where you can change its status and priority, comment, and start an agent.
- a7fd4d3: Argus for Mac's Issues screen is now a Linear board with status columns and priority swimlanes, a list view, Assigned / Created / Subscribed scopes, and an issue inspector where you comment, change status and priority, and start an agent.
- a7fd4d3: The Issues screen is now a Linear board: a column per status, a swimlane per priority, Assigned / Created / Subscribed views, and a detail view where you read the whole ticket, comment, change its status and priority, and start an agent on it.
- a7fd4d3: The iPhone shows a Linear issue the way Linear does: properties, coloured labels, related issues, resources, and an activity timeline of changes and comment threads you can reply in.
- a7fd4d3: In the Mac app, a Linear issue opens as a full page with its properties beside it, copy link, ID and branch buttons, previous and next issue, and an activity timeline with threaded replies.
- a7fd4d3: Issues open as a full page like in Linear: the whole activity feed with comment threads, replies and reactions, related issues, linked pull requests, colored labels, t-shirt estimates, and previous / next to walk your list.
- a7fd4d3: Start agents from Linear issues on your iPhone: pick one or several in New agent and each gets its own worktree and agent. Sessions started from an issue link back to it, and the computer's page shows which integrations are connected.
- a7fd4d3: The Mac app can start sessions from Linear issues in New Session, shows a session's issue in its context card, and connects Linear and Figma in Settings → Integrations.
- a7fd4d3: The iPhone app has a Linear issues list in the inbox: open the session already on an issue, or start an agent on it in the project you pick.
- a7fd4d3: The Mac app's sidebar shows an Issues screen while Linear is connected, listing your open issues with the session on each or a one-click start.
- a7fd4d3: A new Issues screen in the sidebar lists your open Linear issues, shows which ones an agent is already working on, and starts an agent on any of the others in one click.
- a7fd4d3: Automations that watch Linear fetch your issues through the Linear connection in Settings → Integrations, so they no longer spend agent time on it or stop when an MCP sign-in expires.
- a7fd4d3: Sign in to Linear through the browser from Settings → Integrations, on the desktop and the Mac app, as an alternative to pasting an API key. The sign-in refreshes itself.
- a7fd4d3: When a session's pull request opens or it merges, Argus comments on its Linear issue with the changes and screenshots of the session's simulators. Choose when under Settings → Integrations → Report back.
- a7fd4d3: Start agents from Linear issues: pick one or several in the start composer, or paste an issue link. Each issue gets its own worktree on Linear's branch name, moves to In Progress, and agents can read and comment on issues themselves.
- a7fd4d3: Argus for Mac checks for updates on your update channel, and **Check for Updates…** in the Argus menu checks right away.
- a7fd4d3: The Mac app's dropdowns now open right below their button as a styled list with icons, shortcuts and checkmarks, and "Open in" shows each editor's own app icon.
- a7fd4d3: The Mac app has a calmer, flatter look: a searchable sidebar with compact session rows and its other screens as small icons along the bottom, a "Project / Session" breadcrumb with icon toggles in the toolbar, and a small card showing the session's machine, editor, branch, push and changes.
- a7fd4d3: The Mac app has a Git menu with Grove's shortcuts for fetch, pull, push, branch, merge, rebase, pull requests, commit and stash while a session's git panel is open.
- a7fd4d3: The Mac app's Home shows your Claude plan limits at a glance next to the title and drops the Active agents and Devices sections.
- a7fd4d3: The Mac app's issue board matches Linear's: it opens on the backlog and every status with open issues, lists all of your teams' statuses under hidden columns, uses Linear's status and label colors, and filters from a searchable two-step menu.
- a7fd4d3: An issue's status and priority open a searchable menu like Linear's, with number keys to pick a value and S / P to open it in the Mac app. Hovering a property shows how long the issue spent in each status, or who last changed it.
- a7fd4d3: The Mac app plays videos and shows images attached to Linear issues inline in the issue.
- a7fd4d3: Argus for Mac has a menu bar item: agents that need you and what's running, pairing a device, approving a join, your Argus account and updates. Turn it off, or have Argus open at login, in Settings → General; it starts off when Argus Server is installed.
- a7fd4d3: Mac chats read in one centred column: replies sit on the page, each turn's tool calls fold into a "Worked for …" line you can open, and the message box keeps model, effort and permission mode as pills along its foot. A new agent opens on a centred "What should we work on?" prompt.
- a7fd4d3: In the Mac app, a session's context card now switches between its Agent, Code and Git views and lists its recent chats in a searchable dialog. Sessions open on their agents, with the "What should we work on?" composer when none are running yet.
- a7fd4d3: The Mac app's Settings now lists its sections on the left and lays each one out as clean groups of rows, with colour scheme and colour theme picked from preview cards. The command palette groups its results with their shortcuts and shows the keys that drive it.
- a7fd4d3: The Mac app's terminals, device, browser, files, diff and pull request now open as tabs in one side panel that stays closed until you open it, with a + menu, letter shortcuts and a button to fill the window.
- a7fd4d3: Add Muted, a black-and-white colour theme that is now the default. Anyone who already picked a colour theme keeps it.
- a7fd4d3: Argus Server is now a native Mac app: a menu bar item that keeps your agents running, pairs devices with a QR code, links to your Argus account and approves joins, opens at login, comes back after a crash, and updates itself when no agent is running.
- a7fd4d3: First-run onboarding now suggests the projects you've used the Claude Code CLI in, with their chat counts and when you last worked there, so you can pick several and add them in one go.
- a7fd4d3: Stream and control iOS simulators running on another Mac over SSH. Add the Mac under Settings → Tools → Device hosts, and its simulators show up in every device picker, on the Mac app and on your phone, labelled with that Mac's name.
- a7fd4d3: The iPhone app, the Mac app and the desktop app move to a faster way into a computer when your network changes, and fall back to the next one when an address stops answering.
- a7fd4d3: Argus Server's menu bar item can now link the server to your Argus account, approve devices waiting to join, switch the managed tunnel, rename the computer and unlink it.
- a7fd4d3: A session shows chips for its issue and design frames next to its name; the issue opens over the Issues board and the frames in the design viewer.
- a7fd4d3: Start an agent by typing on a project's home: choose whether it runs in the current checkout or a new worktree, and the branch is named from your prompt. This replaces the separate New Session and Start Agent dialogs.
- a7fd4d3: The Usage screen gains Cost and Tokens tabs that chart your Claude Code usage over the past day, week, month or quarter, with an estimated API cost, a split by token type and a per-model breakdown.
- a7fd4d3: A new Usage screen shows how much of each Claude plan limit is left — the 5-hour session, weekly caps and monthly spend — with reset countdowns and whether you are ahead of pace.

### Patch Changes

- a7fd4d3: A Mac or iPhone waiting to join your account now picks up where it left off after a restart instead of asking again, and a device approved while it was closed shows the code to check and joins once you confirm it.
- a7fd4d3: Computers on your Argus account now flip between online and offline while the list is open, instead of only when you reopen it.
- a7fd4d3: Clickable chips in the Mac app now show the pointing-hand cursor.
- a7fd4d3: Chat history no longer fills up with one-off title generation chats from the Claude Code CLI.
- a7fd4d3: Bundles conductor 0.34.2, which can drive macOS apps and picks devices by name.
- a7fd4d3: The context meter shows the right window size for 1M-context models like Opus 5.5 and Sonnet 5 from the first message, and remembers it across restarts.
- a7fd4d3: EAS Simulator devices show apps that turn sideways upright, with taps landing where you touch.
- a7fd4d3: The desktop and Mac apps now ask you to confirm the cost before booting an EAS Simulator device starts a billed session.
- a7fd4d3: Sessions on an external drive become available again as soon as the drive is reconnected.
- a7fd4d3: The Sign in with GitHub button shows the GitHub mark on the Mac and the iPhone.
- a7fd4d3: Sessions with no line changes no longer show a "+0 −0" diff stat.
- a7fd4d3: When the Mac or iPhone app asks a host running an older Argus for something it doesn't support yet, it now says the host needs updating instead of showing an "unknown command" error.
- a7fd4d3: Figma links to frames nested inside components now open the right frame, and moving a Linear issue to In Progress works whichever way the issue was referenced.
- a7fd4d3: A computer on your Argus account shows its own id under Gateway on the iPhone instead of an empty device line.
- a7fd4d3: The Issues board hides Triage, Backlog and done, canceled or duplicate statuses by default, like Linear, lists them beside the board to show again, and has a Current cycle filter.
- a7fd4d3: The "Land this work" card on a session's home is cleaner: the branch and its base sit in the header, commit sits next to the change count, and push, pull request and merge share one row.
- a7fd4d3: The Mac app's account settings show proper buttons with the pointing hand.
- a7fd4d3: The released Mac app signs in with Apple in a browser sheet, since Apple doesn't allow the system sheet in apps distributed outside the App Store.
- a7fd4d3: Opening a running automation's session in the Mac app shows its agent's live transcript again, labelled as an automation instead of by its run id.
- a7fd4d3: The Mac app shows the pointing hand over every clickable control, not just tabs.
- a7fd4d3: In the Mac app, ⌘W closes the agent tab in front before closing the window tab or the window.
- a7fd4d3: The Mac app's code view now matches the rest of the app: a flat navigator that starts below the toolbar, quiet Files/Search/Changes tabs and a calmer editor tab bar.
- a7fd4d3: The Mac app's git view now matches the rest of the app: a flat refs sidebar that starts below the toolbar, quiet tabs, and a calmer commit box, file list and diff.
- a7fd4d3: In the Mac app, the copy, edit and fork buttons on your own messages appear beside the message instead of covering it.
- a7fd4d3: An issue's properties sit in a card like the session card, with Start agent on top and status and priority as rows that open their menus.
- a7fd4d3: Linking this Mac to your Argus account says why it failed instead of doing nothing.
- a7fd4d3: Signing in to Linear or Figma from the Mac app's settings now shows as connected once you approve in the browser, even if that takes a while.
- a7fd4d3: Project icons in the Mac app show each project's colour again, matching the desktop app.
- a7fd4d3: Hovering a project in the Mac app's sidebar turns its icon into the collapse chevron.
- a7fd4d3: Run and Share only show on a session's Agent view in the Mac app.
- a7fd4d3: In the Mac app, a message you just sent shows its whole bubble straight away instead of starting cut off.
- a7fd4d3: Argus for Mac offers Sign in with Apple for your Argus Account, next to GitHub and an emailed code.
- a7fd4d3: The Mac app's Status filter lists statuses in workflow order and tucks the ones no issue is in under "options not matching any issues", like Linear.
- a7fd4d3: The Mac app shows the pointing hand when hovering agent tabs and other tab strips.
- a7fd4d3: The Mac app's session toolbar shows its view and panel buttons in native toolbar capsules.
- a7fd4d3: Toolbar buttons in the Mac app use the system's own hover and pressed states.
- a7fd4d3: The side panel toggle and run controls sit at the right edge of the Mac app's toolbar.
- a7fd4d3: Switches use amber when they're on in the Muted colour theme.
- a7fd4d3: Onboarding shows in Argus's amber colors, whatever color theme is picked later.
- a7fd4d3: The Back, Skip and Continue buttons in the Mac app's first-run setup stay pinned to the bottom while the step scrolls.
- a7fd4d3: A session's Recent Chats no longer lists chats that are still running, and a past chat that can't be opened now says why instead of looking empty. Past chats from scratch pads and automation runs can be read from the Mac and iPhone apps.
- a7fd4d3: Sending a queued message now adds it to the agent's current turn instead of stopping the agent, so its running work and background tasks carry on.
- a7fd4d3: The whole segment of a segmented control is clickable, not just its label.
- a7fd4d3: Sessions created elsewhere no longer stay stuck on "Setting up…" in the Mac and iPhone apps once their setup finishes.
- a7fd4d3: The sidebar's ahead and behind counts now update right after you push, pull or fetch.
- a7fd4d3: Simulator video is no longer reachable by other machines on your network; remote viewers still connect through the paired, encrypted connection.
- a7fd4d3: Queued messages in the web client can now be sent right away.
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
- Updated dependencies [a7fd4d3]
  - @argus/peacock@0.26.0

## 0.68.0

### Minor Changes

- 40343ff: The Mac code view folds code: hover the line numbers for fold arrows, or use ⌥⌘[ and ⌥⌘] to fold and unfold, and ⌘K ⌘0 / ⌘K ⌘J to fold or unfold everything.
- 1b86c6c: Files and folders in the Mac code view, the Git panel, quick open and the iPhone's file screens show VS Code-style file type icons, and folders in the Files tree open and close with their icon.
- 6fb0848: Code blocks in chat are syntax highlighted in Argus for Mac and on iPhone, for Swift, TypeScript, Kotlin, Python and a dozen more languages.
- a9ec6f2: The iOS app can open a session's files with syntax highlighting: tap a file path in the chat, view a changed file from Changes, find a file by name, or search the whole worktree.
- 9a8f7f3: The Mac app has an Agent menu with the desktop's keyboard shortcuts: start an agent (⇧⌘A), switch agents (⇧⌘] / ⇧⌘[, ⌃⌘1–9), interrupt (⌘.) and focus the chat input (⌘L). Open Session (⇧⌘O), App Home (⇧⌘H), ⌥⌘1–5 for the main screens and ⌥⌘B for the runtime panel join them.
- c425112: Format Document (⇧⌥F) tidies a file in the Mac code view with its language server, and a new Format on save setting does it every time you save.
- d947811: The Mac code view shows errors and warnings as you type, with hover info, completion and go to definition from language servers. A Problems list collects the open files' issues, each one a click from its line or from asking the agent to fix it.
- 29f63b5: Find References (⇧⌃⌘F) in the Mac code view lists every use of a symbol in the navigator's search results.
- 10b5ee0: Rename Symbol (⌃⌘E) in the Mac code view renames a symbol everywhere its language server finds it, leaving any file that changed on disk meanwhile untouched.
- d02921a: The code view in Argus for Mac uses VS Code's keyboard shortcuts: toggle comments, move, copy and delete lines, add cursors and the next match, go to line, step through problems and more, all listed in the Editor, Selection and Go menus.
- 5a17274: The Mac app has a Code view (⌘4) for reading and editing a session's files: chat, diff and blame links open it at the line, ⌘P opens files by name, ⇧⌘F searches the worktree, and agent edits show up live without overwriting yours.
- 4a46a25: Argus for Mac has a device button in the session toolbar that shows and hides the device panel, also on ⌥⌘B, the View menu and the command palette. Each session remembers whether its panel is open, across relaunches.
- 13557d1: Images in Argus for Mac open in a card over the window, sized to the image, with Copy, Save and Open in Preview; Esc or a click outside closes it, and the arrow keys page through a message's images.
- 632d2e7: Hovering a message in Argus for Mac shows its actions, as on the desktop: copy it, edit one of your own and rewind the chat to it, or fork the chat from it into a new session or a new agent.
- 58bd7e8: The Mac app has Back and Forward chevrons in the toolbar, and a mouse's side buttons go back and forward too. ⌘[ and ⌘] now live in the Go menu.
- 6e4aec3: The Mac code view gains Open Quickly (⇧⌘O) for jumping to any file or symbol, and ⌘T for symbols across the session. ⌘P understands `@` for symbols in the file, `#` for symbols in the session and `:` for a line.
- f535c54: The Mac app's code view formats with your project's own Prettier, SwiftFormat or swift-format, on save and with Format Document. Format on save is now Automatic, Always or Never; Automatic formats only when the project has a formatter, and a file that fails to format is still saved.
- 751c0b1: Argus for Mac shows fenced code in its own tinted box with syntax colours, scrolling long lines sideways instead of wrapping them.
- 751c0b1: In Argus for Mac you can drag to select chat text across several messages and copy it with ⌘C or the context menu; ⌘A selects a whole message.
- d30313f: Diffs in the Mac app's Git panel switch between a Unified view, with every addition and deletion inline, and Split from the diff header. The choice is remembered per Argus home and no longer flips back when another Argus build is open.
- 76ffa45: Queued messages have a Send now button on the desktop, the Mac app and the phone: it interrupts what the agent is doing and delivers that message straight away. Two queued messages no longer go out together when a turn ends.
- ab03038: A simulator that can't boot because its data is missing, or whose runtime isn't installed, now says so in a short message with Erase and Delete buttons instead of showing the raw simctl error. Other boot failures are summed up in one line too.
- d1908a0: Swift files in Xcode projects get diagnostics, completion, go to definition and rename in the code editor once xcode-build-server is installed and the app has been built in the session. The status bar tells you which of the two is missing.
- 82affb9: Symbol search finds classes, functions and other definitions across a session in Swift, TypeScript, JavaScript, Kotlin, Java, Objective-C, Python, Ruby, Go and Rust, even when no language server is running.

### Patch Changes

- 140f4c3: The account picker in the chat input now always shows the account you switched to in Settings, and accounts that hit their usage limit no longer look selected.
- aeceec7: The project root and every session now show the branch they are actually on, even after you switch branches in another git tool or a terminal.
- 39f8459: Message timestamps in the agent chat no longer cover the start of a message or a tool call's title when you hover it.
- c821da1: Images you attach to a message now stay in the chat input with your draft when you switch views or agents, or relaunch the app, on the Mac and the phone.
- f651bf6: Clicking a simulator or emulator on the Mac or the phone taps it, instead of sometimes registering as a long press.
- fa30ab0: The Mac code view shows line numbers from the start, keeps them inside the editor as it scrolls, and scrolls long lines sideways when wrapping is off.
- 0cde9ca: Empty screens in the Mac app, like a new agent's "Nothing yet", now sit in the middle of their pane at any window size.
- 6ae506d: ⌘W closes a device popout or any other secondary window in the Mac app, instead of only ever closing tabs in the main window.
- b8201d9: The Mac app's code navigator stays open when you open a file, and remembers whether it was shown and how wide it was.
- 29f4ac2: The Mac app marks projects whose sessions live on an external drive, and greys out sessions whose drive is disconnected so they can't be opened. Plugging a drive in or ejecting it now updates the sidebar right away, on every client.
- c7ec868: One click on the Mac app's window while it's in the background brings it forward, instead of needing a double click.
- 9f661e3: Switching to a session's Git tab in Argus for Mac is much faster in large repositories: its changes, branches, tags and stashes load ahead of time, and the Tags list starts collapsed, as on the desktop.
- 704d1e4: In the Mac app, editing a queued message (and other multi-line fields such as feedback and commit messages) wraps the existing text, grows with it and then scrolls, instead of showing one long line.
- 45a700e: A diff in the Mac app's Git panel that only adds or only removes lines shows as a single column, even in Split, and a new or deleted file shows one line-number gutter.
- 225f051: The Mac app's Home, Agents and Git switcher is now a pill tab bar with icons, and Git shows how many files have changed.
- 05198ba: The view switcher at the top of an Argus for Mac session window stays in place when you switch between Home, Agents, Code and Git; git actions that don't fit beside it move into a More menu.
- 93a1840: The Mac app's sidebar shows each project's root checkout in the project header, with its branch, agents and commits ahead or behind, and the project's sessions fold away under it.
- b601a8b: A queued message no longer lingers in the Mac and iPhone chat after the agent has picked it up.
- 5840465: In the Mac app's Open Quickly, the arrow keys move through the results while you type, and Return opens the selected one.
- d24ec50: The device panel in Argus for Mac switches between Simulate, Inspect and Logs with pill buttons like the view switcher's, instead of a pop-up menu when the panel is narrow.
- 0c17203: Argus for Mac now orders a session's views Home, Agents, Code, Git, with ⌘3 for Code and ⌘4 for Git, and lists all four in the command palette.
- b838766: The Mac app's sidebar now has an Add repository button at the bottom.
- 0c083cc: The Mac app's Add repository button no longer covers the last project in the sidebar.
- f01d6c1: The Mac app's sidebar has a Home item at the top that takes you back to the app home.
- 47ba957: Typing into a simulator and its Home, Apple TV remote and other hardware buttons work in the Mac app.
- f259c37: The Mac app's code view status bar names the file's language once instead of twice.
- 8066eff: In Argus for Mac, a tool call or tool group opens on the first click even when another app was in front.
- f802c83: Argus for Mac's session toolbar controls — sharing, the run button, the terminal toggle and the git actions — now share the view switcher's look: one capsule with flat buttons, instead of a smaller pill inside a pill.
- 908b969: Going back to a chat in Argus for Mac shows it exactly where you left it, without flashing while it lays the conversation out again.
- 751c0b1: Links in the Argus for Mac chat are underlined, show a pointing hand, and open on click: web links in your browser, file links the way the desktop opens them, saved chats included.
- b1e59f8: Scrolling up in an Argus for Mac chat while the agent writes keeps you where you are instead of snapping back to the newest message, and rows that finish measuring above you no longer push the text you're reading.
- eedf6d8: Scrolling a long chat in the Mac app keeps its momentum over code blocks and diff cards, rows no longer slide or jump into place while you scroll, and fast scrolling stutters far less.
- e130689: The Mac app no longer shows a chat message's timestamp tooltip over the sidebar or other panels.
- f5a6a2b: An Apple TV or Android TV in a narrow runtime panel on the Mac shows its remote under the picture, so the picture keeps its size, and no longer offers Rotate.
- 1b542fa: The Mac app's window title no longer repeats the branch when a session is named after it.
- d0637a6: In the Mac and iPhone apps, a subagent shows its task and a live list of its latest tool calls while collapsed, like the desktop does. Click it to see every call.
- 12e7104: The code editor no longer shows false Swift errors such as "No such module 'UIKit'" in Xcode projects; the status bar explains why Swift intelligence is unavailable there. Each Swift package in a repository now gets its own language server.
- bbe1eaa: Inspecting a tvOS app now says plainly that inspection isn't available for tvOS yet, instead of offering a restart that fails with a build error.
- Updated dependencies [39f8459]
  - @argus/peacock@0.25.1

## 0.67.0

### Minor Changes

- fb8b75d: Argus opens a local connection that Argus for Mac can join as a second window, so both apps can show the same projects and agents at once.
- ed8216f: Argus for Mac opens as a second window on the Electron app's Argus when that is already running, instead of asking you to quit it. A toolbar badge shows it's attached, and you can still choose to take over.
- 48c21f4: In Argus for Mac, a session's Home, Agents and Git views switch from a centred control in the toolbar, from the View menu, or with ⌘1, ⌘2 and ⌘3.

### Patch Changes

- 749c716: Long chats stream without slowing the desktop down, and a popped-out or reloaded window shows the whole conversation right away. Older messages load as you scroll up.
- b206d2c: Chats no longer show empty rows or blank tool cards for the agent's internal bookkeeping, such as thinking-only turns and loading deferred tools, and calls cut off when an agent stopped now read "Interrupted".
- 14a6b60: Following a very long conversation from your phone or Argus for Mac no longer slows the desktop down.
- 4ea8b82: Very long agent conversations stay responsive while the agent works, even after scrolling back through older messages or resizing the window.
- 26b177b: Saving a very long conversation while the agent is working no longer stalls the app.
- f015cd6: In Argus for Mac, the chat takes the room a wider window gives and the device panel keeps its width, as in the desktop app.
- 94c52df: The Mac app shows your projects within a second of launching instead of waiting on the Claude account check first.
- b9f64b4: Argus for Mac opens long chats and saved chats faster, and no longer stalls while saving a long conversation.
- d918652: The Mac app no longer flashes "No Claude account authenticated", "No projects yet" or empty agent and device lists while it is still loading them at launch.
- c4c0798: The Mac app no longer stutters while a long conversation is saving or being reopened.
- 274588c: The Mac app stays responsive on very long agent conversations: only the latest messages are drawn, older ones appear as you scroll up, and resizing the window or sidebars no longer freezes it.
- 8db0040: In Argus for Mac, pasting an image or a copied image file into the chat attaches it, and images and files can be dropped anywhere on the conversation, not just on the message field.
- 798f3b4: In Argus for Mac, returning to a session shows the agent you last had open there, and a resumed chat opens straight away.
- 1404514: In Argus for Mac, long chats full of screenshots and tool output open and resize without stalling.
- 51d8e1e: Argus for Mac no longer freezes when you scroll through a long chat; reading back to the first message stays smooth and keeps your place as older messages load.
- 9feed4b: Session setup commands no longer fail now and then when your shell's startup files ask a question, such as oh-my-zsh's "update now?" prompt.
- ba007d0: The browser client follows a running agent's chat as it changes instead of reloading it on every update.

## 0.66.0

### Minor Changes

- 7b88684: Projects can now continue agents automatically once a Claude usage limit resets. Turn it on under Project Settings → Agent.
- ed7b0cd: The phone lists every agent on your computer in one place, across projects, with the ones working or waiting on you first.
- 7b31d1f: On the phone you can now draft an automation from a description, see an automation's track record, delete a run, and set the computer's autonomy cap.
- b1475c5: The phone's automation editor shows a schedule's next runs and won't save one that is invalid or never fires.
- 7b31d1f: The phone can set a default permission mode for the agents you start from it, and lists the warnings and errors it showed you under Settings.
- 7b31d1f: The phone has a screen for each inbox proposal, where you can start it with a note, ask the automation for a revision, or read what became of it.
- 61b0ca6: Messages you send from the phone appear right away with a sending indicator, including ones queued while the agent is busy.
- b592392: The phone can now apply, pop and drop a session's stashes, list its tags, and amend the last commit.
- c6aa5f8: Terminal output on the phone now streams live instead of refreshing every two seconds.
- acc8f70: Follow a session's terminals and dev servers from your phone: their output updates as it runs.
- 40a5499: An agent waiting for a usage limit to reset now shows when it will continue automatically.
- 1da7160: The usage-limit banner has a Cancel button that stops an agent from being continued automatically until one of its turns gets through.
- 5ba6764: The Mac app blames a file at any branch, tag or commit, not only ones on the checked-out branch's line.
- 148a07d: Starting with this release, only one Argus runs on your projects at a time — this app, the Mac app beta or the standalone host. Opening a second one tells you which app has them open and offers to quit it and carry on, which is how you hand over between this app and the Mac app.
- 9cace55: Your preferences — theme, display size, agent defaults, editors, git views and telemetry choice — and picks such as recent projects, each session's device and favourite branches are now kept with your Argus home, so Argus for Mac opens with the same ones. The Electron app copies the ones it had the first time it starts.
- 78b4dd2: Paired devices and MCP sign-ins are now stored in a format Argus for Mac can read too. The Electron app moves existing ones over when it starts, and keeps using them as they are until the move succeeds.

### Patch Changes

- 2d04f6d: Agents started from an automation proposal or run now show the prompt they were given at the top of their chat, on desktop and on the phone.
- 63165eb: An automation run's transcript can be opened again after Argus restarts, and from clients connected to the host.
- 854e91c: Browser DevTools and agent browsers recover after the browser process dies, instead of pointing at a dead connection until Argus restarts.
- 1b1b8a3: Typing into the embedded browser no longer enters each key twice.
- 4d39b02: Comparing two branches warns again when merging them would conflict.
- 5d1141f: The Dock icon now follows your dark, light or tinted appearance instead of always showing the light version.
- 99aa799: Home, Back and typing now reach Android emulators that were created without a hardware keyboard, such as many API 36 AVDs.
- 218f369: Two tool calls in a row now fold into one row, and with "Expand image reads" on, image reads stay visible outside the folded group.
- 8fd11a5: A git command that fails on a branch or file with "conflict" in its name no longer reports a paused merge.
- 53a6dc3: A phone paired with a host that has no Argus window open now shows agent transcripts, delivers its messages (queued ones too), and finds finished runs in the chat history.
- 8352d2f: The standalone host no longer hangs on the keychain when it runs with a different home folder.
- 59a22dc: A host started from outside its install folder now gives agents their Argus instructions again.
- 9a34a2d: A host whose state lives in a temporary folder keeps reading its paired devices after updating, and says why remote access failed instead of printing an address nobody can connect to.
- 8bb89f6: The phone's Agents list now updates on its own as agents start, finish or wait for you.
- c5dcd9c: Creating an automation from the phone works again, and setting its autonomy back to "inherit" now saves.
- 0d73b19: The phone no longer shows stray timestamps between messages in an agent's transcript, and runs of tool calls fold together again.
- d2228c8: The phone no longer forgets a computer's Tailscale or tunnel address after connecting while that address was off, so it can still reach the computer away from home.
- 9c2f4c4: Tool calls waiting for your approval on the phone, including ones a sub-agent makes, are never folded into a collapsed group and can be answered in place.
- 4d166b0: Inbox proposal buttons on the phone show their full labels instead of cutting them off.
- 3d4c93b: Quick runs started from the phone no longer fail to start.
- 87b371f: Opening an agent that has already stopped on the phone, such as a finished automation run's, now says so instead of offering a message box that can only fail.
- cc2e306: The phone no longer shows a usage-limit "continues at" banner for an agent that has already stopped.
- 09456a6: The Mac app's commit list keeps branch badges and long subjects inside the Subject column instead of drawing over the author.
- a48cd32: The Mac app's branch comparison no longer shows a cancellation error when the repository refreshes while it loads.
- 509d265: Display size in the Mac app now scales all text, including the sidebars, transcripts, diffs, blame and the commit list.
- f8819d9: The Mac app's branch comparison for a session on another computer now shows the merge base and whether merging would conflict.
- f2ecd20: The Mac app marks an agent spawned by another agent as its sub-agent in the session's tab strip.
- e4da3a0: The Mac app's git views for a worktree session no longer refresh for activity in the repository's other worktrees.
- e27a6c3: Testing a command-line MCP server now lists the tools it offers, as it already did for HTTP servers.
- 78b07ad: A project's home session is back as soon as the host restarts, so clients that connect afterwards see it without reopening the project.
- e484496: Adding a project by a path spelled differently (with `..` or a trailing slash) no longer lists it twice.
- a1ca03d: Notifications an agent sends you now appear as their own highlighted card in the chat and are never folded away with other tool calls.
- 0697be4: Argus only cleans up leftover terminal and agent processes from its own previous run, so a second Argus on the same Mac no longer touches the first one's.
- dd61181: Generating a project's `.argus.json` with Claude no longer waits on input it never gets, and shows the real reason when it fails.
- b16919f: On the phone, a permission answer the computer refuses now brings the prompt back with the reason, instead of silently disappearing.
- 2967113: The Mac app's git views for a session on another computer now update as soon as files or commits change there, instead of waiting for your next action.
- c2b6f9b: Git commands a connected Mac runs on this computer stop when it disconnects, and the scratch files they leave in the repository are cleaned up.
- 1a84b1c: Sessions whose worktrees live behind a symlinked folder (such as `/tmp` on macOS) now come back after a restart instead of disappearing.
- 50aaa0e: A session's setup terminal keeps its Setup name after the window reloads, instead of coming back as a plain shell.
- 8253333: A project's main session keeps the same identity and name across restarts, so links to it and connected devices no longer lose track of it.
- e3ccde6: Sessions on an external drive no longer disappear when the drive is unplugged and macOS leaves an empty folder in its place, and reconnecting the drive never deletes a worktree Argus lost track of.
- db92294: The phone no longer offers to answer a permission prompt for an agent that has stopped, and says plainly when an answer arrives too late.
- 2cf204c: The Mac app and the phone no longer lose requests sent in quick succession, which left git views on another computer waiting two minutes before they updated again.
- Updated dependencies [40a5499]
- Updated dependencies [1da7160]
  - @argus/peacock@0.25.0

## 0.65.0

### Minor Changes

- 85f3580: Agents now send you a notification on your desktop and phone when something worth knowing happens while you're away, like a long build finishing, even when they carry on without you.
- 85f3580: Automations have an Extra instructions field: rules added on top of the playbook on every run, so you can adjust a built-in automation and still get its playbook updates.
- 85f3580: The phone app has a new setting that automatically expands Read tool calls that returned an image, so screenshots show in the chat without a tap.
- 242636f: The phone app now shows why a session's setup failed and lets you retry it or mark it ready.
- 85f3580: Proposal cards on the desktop and phone now show each step of a start — creating the worktree, running setup, starting the agent — and say why a start failed, with a button to try again.
- 09b829c: Turning on remote access now lets devices on your network connect directly by IP, with no separate Local network switch. Tailscale and Cloudflare tunnels are only needed to connect from outside your network.
- 85f3580: Sessions that are being set up or deleted now show a progress bar with a live status line, on desktop and on the phone, so a slow one is easy to tell from a stuck one.

### Patch Changes

- 85f3580: Slash-command usage counts also stay on your Mac now, and leftover session files are cleaned out of worktree folders.
- 85f3580: Deleting a session no longer fails with "Directory not empty" when something is still writing into its worktree.
- 89f15da: The embedded browser's back/forward state and setup-check progress now update in popout windows and on desktops connected to a remote host.
- aa0f89a: If Argus can't read its list of paired devices, remote access now stays off and reports why instead of starting over and forgetting every paired device.
- 85f3580: Moving worktrees to another drive no longer breaks git in projects that use submodules.
- 85f3580: Starting a proposal whose worktree can't be created now shows the error instead of loading forever, and the proposal can be started again.
- 85f3580: Fix a deleted session's branch staying "already used by session", so a new session can be created on that branch again.
- 85f3580: An agent resumed by an orchestrator now shows the work it does right after resuming instead of an empty chat.
- 85f3580: A session no longer fails to start when a git hook in the project errors after its worktree has already been created.
- Updated dependencies [85f3580]
  - @argus/peacock@0.24.0

## 0.64.0

### Minor Changes

- 3b042ae: Sessions stored on an external drive show a small drive icon in the sidebar and in the iOS app.

### Patch Changes

- 2bc16fe: Chat history now stays on your Mac instead of following worktrees to another drive, so it survives changing the worktree location and stays available when that drive is disconnected.
- b23d5dd: The app home screen no longer shows the Remote access, Open repo and New session buttons; they remain on each project's home screen.
- 346ae7d: Moved worktrees show their new location right away instead of after a restart.
- 8330766: Moving worktrees to a new location now shows a progress bar and which worktree is being moved, and no longer freezes Argus while copying between drives.
- Updated dependencies [3b042ae]
  - @argus/peacock@0.23.0

## 0.63.0

### Minor Changes

- 678fe4b: Orchestrating agents can now find agents that stopped or were lost to a crash and resume them with their full conversation.

## 0.62.1

### Patch Changes

- 8fcdcee: Changing a project's worktree location now offers to move its existing worktrees instead of reporting that there are none.
- 977bb03: Agents waiting on a question or permission no longer show as stopped.
- 3511d86: Picking a different Claude account for a new agent that hasn't been messaged yet now runs it on that account, and the phone app's chat input can switch accounts too. A switch that fails now shows an error instead of claiming the new account.

## 0.62.0

### Minor Changes

- 549741c: Automation runs can now read GitHub CI logs, artifact lists and the contents of test artifacts, including read-only runs.

### Patch Changes

- 4f7dfbd: Read-only automation runs can now withdraw their own proposals once the branch, PR or issue behind them is gone.
- e5419f6: The inbox no longer lists started work under "Argus is on it" once its session has been merged or deleted.
- c723676: Text fields in the iOS app now offer autocorrect, predictive text and capitalization for written input like plan feedback and messages, while branch names, codes and paths stay verbatim.
- 5c981f1: Handing a plan off to a new session from the iOS app now starts the agent on your computer, even if the phone is locked or the app is closed while the session sets up.
- fcd6564: An account marked Limit reached is re-checked in the background, so the badge clears once its quota resets instead of lingering until an agent runs on it.

## 0.61.0

### Minor Changes

- a2215da: Argus has a new peacock-eye app icon. On macOS 26 it follows light and dark mode, and the iPhone app gets dark and tinted versions.
- a2215da: Scratch pads let you start an agent that belongs to no project, in its own folder, from the sidebar, the command palette or the iOS app.

### Patch Changes

- a2215da: Accounts are no longer marked as signed out or out of usage just because an agent read or wrote text about limits, and session limits are now recognised as a spent quota.
- a2215da: Agent status now follows Claude Code's own busy state, so an agent that keeps working after a reply, such as while background tasks finish, no longer shows as idle.
- a2215da: Read-only automation runs now file their report and save memories instead of skipping them because plan mode is on.
- a2215da: Automation runs no longer show up as projects under Recent projects on the home screen.
- a2215da: The iOS app opens agents with long transcripts instead of dropping the connection and showing an empty conversation.
- a2215da: Tapping a notification while the iOS app is locked no longer crashes it; the app asks you to unlock, then opens the agent.
- c9f6c34: Tool search calls now list the tools they loaded instead of showing empty result rows.
- Updated dependencies [a2215da]
  - @argus/peacock@0.22.0

## 0.60.0

### Minor Changes

- 7dcafbe: Automations keep memories between runs, so they stop re-learning your codebase every time. You can read, edit and delete them in the automation's settings.
- 11f210d: The iOS app can now change which branch a session merges into, and shows the current one on the "Land this work" card.
- 3b2123f: Tapping a branch in the iOS app now opens it: its history, each commit's diff, a comparison with the checked-out branch, and the same actions as the desktop's branch menu — switch, branch from it, merge, rebase, push, pull, rename, pin, open a PR and delete.
- b360919: Merging a session into its base branch now asks whether to keep every commit or squash them into one — it no longer squashes silently.
- 719f4be: Proposals in the inbox have a View run button that opens the automation run that raised them, so you can read its report or leave feedback without hunting for it — on desktop and on your phone.

### Patch Changes

- 7dede34: The branch menu's rebase item now says which branch gets rebased, Open PR on GitHub opens the right repository, and deleting a branch that isn't fully merged asks before losing its commits.
- 6ac73e5: On iOS, linked-project chips on your own messages now line up with the message on the right.
- 149e9ca: The iOS app now reports anonymous usage and crash data, with the same privacy controls as the desktop app. Pick how much to share on first launch, and change it any time under Settings → Privacy.
- 53b726e: On iPhone, linked projects are cleared after a message is sent, so they no longer carry over to the next one.
- f4c733b: Fixed a merge against a base like `origin/main` collapsing the session's commits before failing. The base is checked first, and a session pointed at a remote-tracking branch is repaired to the local branch behind it.
- f49ca0a: The context meter uses the window size Claude Code reports for the model, so 1M-context models no longer show as 200k.
- Updated dependencies [719f4be]
  - @argus/peacock@0.21.0

## 0.59.0

### Minor Changes

- a73842e: Each automation can opt out of retrying on another Claude account when it hits a usage limit, from the desktop editor or the phone.
- cff9f8f: When an automation run hits a Claude usage limit, it retries on your other signed-in Claude accounts before failing.

### Patch Changes

- 7720bb2: Automation runs that hit a usage limit or end in an error are now marked as failed instead of succeeded.

## 0.58.1

### Patch Changes

- 545064d: The Claude account warning on the Home screen now checks every signed-in account instead of only the selected one, and says which case you are in: a rate-limited or signed-out account selected, every account out of usage, or nobody signed in.

## 0.58.0

### Minor Changes

- a52a6a0: Manage Claude accounts from your phone: add, remove, rename and switch accounts
  from Settings, and finish a sign-in by pasting the code your computer shows.

### Patch Changes

- a1a9a9d: The account switcher now shows which account you are actually signed in as, and
  tells a spent weekly limit apart from an expired sign-in. The limit badge clears
  on its own once a run succeeds.
- Updated dependencies [a1a9a9d]
  - @argus/peacock@0.20.0

## 0.57.0

### Minor Changes

- 032d203: Rewrite an automation's playbook with Claude from its configuration — describe what should change and review the result before it is saved.
- 361e039: Disagree with an automation report: **Give feedback** on a finished run hands your note back to that run's own agent, which re-checks what it claimed and publishes a corrected report. Feedback only ever adds proposals — the ones already in your inbox stay put unless you switch on "Let it remove proposals".
- 7f26087: Pick which runner a new agent starts on from the iOS app, alongside its model and permission mode.
- c7abc56: Set an automation's time limit from the iOS app, alongside the other guardrails.
- 76f5610: Rewrite an automation's playbook with Claude from the iOS app, the same as on the desktop.
- 1ceb8cf: Stopped agents on iOS are now listed under the session they ran in, instead of one long list at the bottom of the project. Only the ones whose session is gone stay at the bottom.

### Patch Changes

- d04811a: Fix Android emulators showing no video in the iOS and web clients.
- 29866ab: The iOS chat input now offers autocorrect, predictive text and sentence capitals, and collapses back to one line after you send.
- 27ed3be: Editing a queued message on iOS now opens a proper editor instead of an inline field that scrolled away and wouldn't take the keyboard.
- 81fc794: Fixes a message sent from the iOS app jumping ahead of the agent's current turn instead of waiting in the queue.
- 5df89c6: The iOS app now lists every saved conversation a project kept, not just the twenty most recent.
- d1492dc: The Standup digest no longer reports already-merged branches as unshipped — it now checks whether the work is really missing from the base branch before asking you to open a PR.

## 0.56.0

### Minor Changes

- 9d7eaf0: Automations can now pick their own runner and model instead of always using the app default, and the sessions their proposals start inherit it. Editable from the desktop editor and from your phone.
- a741578: Automations can now create their worktrees in a separate location, so a busy automation doesn't fill up your boot disk. Set it app-wide in Settings → Worktrees or per project in Project Settings; leave it empty and automations use the same place as your own sessions.

## 0.55.0

### Minor Changes

- 4a1402a: Pick a runner per agent instead of per session. Each new agent starts on the session's runner and can be switched until you send its first message, so one tab can run on a custom gateway while its siblings stay on Claude Code. The picker also stops claiming a switch that the app refused.

### Patch Changes

- effbe9a: The Apex runner preset now exposes a context-window field, so auto-compact can use the gateway's real limit instead of assuming 200k.
- bc535cd: CLI diagnostics like an unrecognized model id now read as warnings in the transcript, with their details spelled out instead of dumped as raw JSON. They were styled as errors, which made a harmless notice look like the run had failed.
- 864d296: Fixed a connected Mac showing no projects: its repositories were being registered against your own machine instead of the one they live on. Closing a project from a remote tab no longer closes your local copy of it either.
- 5d07388: Resuming a conversation, reopening a closed tab, or forking a chat now stays on the runner that produced it instead of falling back to the session's default.
- 864d296: The warnings and errors badge now opens the notifications screen when clicked from Home, instead of doing nothing.
- Updated dependencies [bc535cd]
  - @argus/peacock@0.19.0

## 0.54.0

### Minor Changes

- cf0bbe7: Automations now have an editable time limit. A long playbook no longer fails at a fixed twenty minutes — raise the limit on the automation, and a run that does hit it says so plainly instead of showing an agent id.
- 9e540b5: Argus now remembers which projects it has open across restarts, so a Mac you connect to comes back with its sidebar intact instead of empty — and any client that attaches to it sees those projects straight away.

## 0.53.1

### Patch Changes

- 1731950: An automation now runs at the level it sets for itself unless you actually pick a default autonomy in Settings, where "No cap" is the new default. Previously an untouched setting quietly capped every automation at Propose, so a Draft automation would only ever file proposals.
- 6cd3543: A message the phone couldn't hand to your computer now shows as "Not sent" with a retry, instead of looking delivered and quietly disappearing.
- 963cf7f: Inbox actions on the phone now wrap onto a second row instead of squeezing their labels into unreadable slivers.
- f0c4fdf: The chat input on iPhone really does shrink back to one line after a message is sent.
- b625c1d: The phone's background-push screen no longer suggests re-pairing to clear a stuck push registration — pairing was never what held it.
- 8d76141: An agent started from the phone no longer sits there spinning without ever picking up your first message.

## 0.53.0

### Minor Changes

- e7a6060: Hand off between the Mac and the iPhone app: whichever session you have open is offered on the other device, from the lock screen or the Dock.
- fdc48a3: Automations can now be created, edited and deleted from the iPhone app — schedule, projects, signal sources, autonomy, guardrails and the playbook — and paused straight from the automation screen.
- 89d365c: Commit, push and merge a session's branch straight from the iPhone app — the Changes screen now ends the loop instead of sending you back to your computer.
- c851b23: Pull requests reach the iPhone: see the ones waiting on you, read their checks and conversation, comment, merge, and open one for a session's branch straight from Changes.
- 4fb6b36: Run a playbook once from the iPhone with Quick run — nothing is saved behind it — and promote one that proved useful into a real automation from its run.
- d0cd6dc: New sessions on the iPhone can branch off a chosen base branch or adopt an existing one, and a new agent can be started on a specific model and permission mode.
- f2ea401: Morning triage now focuses on finding tickets to work on: it ranks your assigned issues, digs into the unclaimed backlog when those run short, and only raises a review when one is genuinely blocking someone.
- 5fe9005: Keep worktrees somewhere other than your boot disk — set a folder app-wide under Settings → Worktrees, or per project, and Argus offers to move the ones you already have.

### Patch Changes

- 4ae80e8: Automations now skip projects stored on a drive that isn't connected, and say so in the report instead of reporting no work found. A cleanup that would delete a branch or session on a disconnected drive is refused.
- 348ec4e: Fix deleting or renaming a session from the iOS app, which quietly did nothing, and show a message when a request to your computer fails.
- 4dc9354: The iPhone app now takes the interaction claim on a device it opens, says who is driving when someone else has it, and offers to take control instead of silently dropping your taps.
- 9cd21f5: The chat input on iPhone shrinks back to one line as soon as a message is sent, instead of staying tall until you type again.
- 1555f81: Session and project lists on the iPhone now update the moment something changes on your computer, instead of waiting for the next poll.
- e4141b8: Picker sheets on iPhone now respond to a tap anywhere on a row instead of only on the label.
- c2b8dbd: A plan on iPhone can now be handed to a brand-new session with "Approve in new session", leaving the current agent in plan mode.
- bb3a997: Approving a plan on iPhone switches the permission chip out of plan mode right away instead of waiting for the next refresh.
- 52956e4: Report list items in the iOS app now read left-aligned instead of centring when they wrap onto several lines.
- 44378b8: Unlocking your phone now refreshes the chat's queued messages and a project's git summary instead of leaving stale numbers on screen.
- 3b7d017: Session headers on iPhone now show the branch they're on, so the project root no longer hides which branch is checked out.
- 4ae80e8: The iPhone app now shows sessions whose drive isn't connected to your computer, greyed out and naming the drive, instead of offering actions that can't run.
- fd91c7c: Tapping a notification on iPhone now opens the agent it came from, including when the tap launches the app from cold.
- b794fc9: The iOS app can now open a plan full screen from an approval request, with the approve and feedback controls still at hand.
- 5fe9005: Sessions stored on a drive that isn't connected now stay in the sidebar, greyed out, and come back untouched when you plug it in. Previously they disappeared, and the worktrees could be left unusable.
- Updated dependencies [4d2a9a2]
  - @argus/peacock@0.18.1

## 0.52.0

### Minor Changes

- f5369e0: Proposals you already handled yourself can be marked as done instead of dismissed, so agreeing with one no longer reads as rejecting it.

### Patch Changes

- 0c9089a: Branch janitor now checks whether a branch's pull request was merged before anything else, so branches that landed as a squash merge stop showing up as unfinished work.
- Updated dependencies [f5369e0]
  - @argus/peacock@0.18.0

## 0.51.0

### Minor Changes

- 1111d9a: Huddle guests now get the same device controls the desktop has. The stream is presented the way the device is actually being held — a landscape iPad no longer shows up sideways, and taps land where you aim them — and you can rotate the device, fold and unfold a foldable, and drive an Apple TV with the Siri Remote.
- 4338b81: A huddle on a wide screen now shows the conversation and the shared device side by side in a resizable split, and the device gets a claim bar that says who's driving with buttons to take control or hand it back.
- 09b1a72: Answer a proposal with "yes, but": add a note to start it with extra instructions the agent follows, or ask the automation for a better version without starting anything.

### Patch Changes

- 7e0d47d: Huddle guests can rename themselves from a new settings button, the huddle now fills a landscape tablet instead of a narrow column, and chat avatars stay round next to multi-line messages.
- 09b1a72: Proposals in the inbox now render their markdown — headings, lists, code blocks and links read properly instead of showing raw syntax.
- a4613c1: Opening a tool call now shows what it was asked to do as labelled fields instead of a block of JSON.
- Updated dependencies [7e0d47d]
- Updated dependencies [4338b81]
- Updated dependencies [1111d9a]
- Updated dependencies [a4613c1]
  - @argus/peacock@0.17.0

## 0.50.0

### Minor Changes

- 6518f06: While you're sharing a device, the simulator now says who is driving it — and warns you when a guest is tapping at it and being refused because someone else holds it. The huddle's People list marks them too, so a guest stuck on a screen that won't answer is no longer invisible to everyone but themselves.
- 6518f06: Sharing an agent now hands you a ready-to-paste invitation — "Ana wants you to join “Fix the login flow” in Argus — <link>" — instead of a bare URL, so whoever gets it knows who sent it and what it opens. The link on its own is still one click away, and you can set the name it uses under Settings → Remote access.
- 6518f06: Huddles now have a chat for the people in them, so you can ask "which build is this?" without going back to Slack. Open it from the Chat button beside Share, or the chat tab if you joined by link — it shows a count of anything said while you were looking elsewhere. The agent never sees these messages, and they go when the huddle ends.
- 6518f06: Huddles now show who is typing. Guests see each other and you — by name — above the message box, and your People list marks anyone mid-sentence, so nobody sends the same thing twice.
- 6518f06: Unread automation reports now show up in the Inbox under "New reports", and the unread dot moved from Automations to the Inbox.
- 6518f06: The pairing confirm screen now says what is asking to pair — "Argus Remote on iPhone 17 Pro", "Argus Web on iPad", "Argus for Mac" — and only offers the second-keyboard grant to another Mac, since a phone or a browser could do nothing with it.
- 6518f06: Plan approvals now offer "Approve in new session" — it opens the new session dialog pre-filled with the plan so the current session can keep working.
- 6518f06: Cleanup proposals now come with the button that carries them out — delete the branch, retire the worktree — behind a confirm that names exactly what goes. Branch janitor uses it: it now proves whether a branch's work already landed (patch-id equivalence, a merged or closed PR, the ticket) and only proposes the deletions it can back up, leaving everything it is unsure about in the report instead of the inbox.
- 6518f06: The remote app can now rotate a simulator and fold an iPhone Duo, and presents the stream the right way up when the device is on its side.
- 6518f06: The remote web client now uses the full screen on an iPad or a desktop browser: your projects and sessions stay in a resizable sidebar beside whatever agent, device or diff you have open. Phones keep the single-column layout.

  Touch handling got a pass too — pinch-zoom works again, the composer stays above the keyboard, the layout clears the notch in landscape, and hover styles no longer stick after a tap. With a hardware keyboard, Cmd+[ and Cmd+] move back and forward, Cmd+\ toggles the sidebar, Cmd+K jumps to the composer and Cmd+/ lists the lot.

  The remote client's model, mode and project pickers, its slash-command list and its @-mention picker now look and behave exactly like the desktop's, and its session cards pick up the desktop styling.

- 6518f06: Apple TV and Android TV devices get a proper on-screen remote in the remote app, and a connected hardware keyboard's arrow keys and Return drive the d-pad.
- 6518f06: An automation's spend ceiling is now editable in its own settings and ships off, for built-in templates as much as for your own. Nothing caps what a run may cost until you say so, and the $5 ceiling older automations were given without asking is cleared on upgrade.
- 6518f06: Morning triage now counts what you already have in flight — open PRs, running sessions, proposals still waiting — and reaches further down its list to top you back up to about four. A quiet morning gets you real work to pick up instead of a reminder to merge something.
- 6518f06: In the web client, Enter now sends (or queues) your message and Shift+Enter starts a new line, matching the desktop app. On a phone, where there's no Shift to reach a new line with, Enter still breaks the line and the send button sends.

### Patch Changes

- 6518f06: Dialogs now share one consistent layout. The automation, device and source-control dialogs no longer run their content against the edge of the window, and every dialog's fields line up with its title.
- 6518f06: Your own messages and queued messages now carry your name while an agent is shared, so guests can tell your messages from each other's instead of seeing unattributed ones.
- 6518f06: Picking a shut-down iOS simulator now boots it automatically instead of sitting on "Connecting to device…" — Xcode 26 and later removed Simulator.app, which used to boot the device as a side effect.

  Folding or unfolding an iPhone Duo no longer leaves the device screen black; the stream now follows the panel switch.

- Updated dependencies [6518f06]
- Updated dependencies [6518f06]
- Updated dependencies [6518f06]
- Updated dependencies [6518f06]
- Updated dependencies [6518f06]
  - @argus/peacock@0.16.0

## 0.49.0

### Minor Changes

- efd8260: Automation runs now see the proposals still waiting in your inbox, so a daily run stops proposing the same thing twice: it replaces its earlier proposal instead, or withdraws it once the PR was merged or the issue closed without you. Anything a run cleared is listed in the Inbox for a day with the reason it gave.
- 591a94b: The built-in Standup digest now proposes the follow-ups it finds — a finished branch with no PR, a green PR waiting on a merge, a session that stalled — instead of only describing them. It re-proposes yesterday's rather than duplicating it, and withdraws anything that shipped overnight.

## 0.48.0

### Minor Changes

- f38bb67: Branch janitor now spots branches finished by a squash merge, which leave no trace in the commit history but do delete their remote. It also covers local branches with no Argus session behind them, proposing the exact command to clear each one.
- b8780e4: Runs can now be deleted outright — from a run's page or its row in the history — removing the report and any proposals it raised. Failed runs can still just be dismissed from the inbox when you only want them out of the way.

## 0.47.0

### Minor Changes

- 256e8c8: Proposals on home are now short summaries that open a full proposal page, where the summary, rationale and the decision itself live.

  Proposals mentioned in an automation's report now link straight to that proposal.

## 0.46.0

### Minor Changes

- 844011e: Automations show their trail in the window title bar — Argus · Automations · the automation · the run — instead of a back link inside the page, and every step is clickable. The session an automation run spawns its agent into now sits under that run too, rather than looking like one of your own worktrees.

### Patch Changes

- Updated dependencies [844011e]
  - @argus/peacock@0.15.0

## 0.45.0

### Minor Changes

- b96c96b: Failed automation runs can now be dismissed from the inbox and from home, the same way proposals can.

### Patch Changes

- ca63787: Resuming a stopped agent from the phone now brings back the whole conversation instead of opening an empty chat.

## 0.44.0

### Minor Changes

- 17ac97d: Show iOS simulators the right way up: the device view now follows the device's orientation, and follows a foldable to whichever screen is lit. Adds Rotate and Fold buttons to the device toolbar.
- 4daf453: New built-in automation: Local branch cleanup. Weekly, it finds the local branches whose pull request already merged and whose remote is gone, and proposes each one for deletion with the exact command to run. Off by default, like every built-in.
- 51d87de: The phone gets an inbox: read what your automations are proposing, start the work, or dismiss it with a reason. Starting one needs the control grant, same as sending an agent a message.
- 13f2c16: Home now shows what needs you: pending proposals you can start or dismiss without leaving the screen, plus automation runs that failed, with a link to the rest of the inbox.
- 66901e6: Inbox proposals now carry their own call to action. An automation that finds a PR needing a reviewer asks you to open it instead of offering to start a session with no code to write, and a proposal with nothing to act on shows only Dismiss.
- 67363d7: Home now highlights automation reports you haven't read yet and lists them first, with a count next to "Recent runs". Run history and the sidebar flag them too. Opening a report clears it, and a fresh report from the same automation retires the one before it.

### Patch Changes

- 9c79242: Rows built on a full-width button — inbox items, list pickers, tree rows — now line their content up on the left instead of floating it in the middle.
- b1600ee: Sharing an agent now tells you what's missing before you start, and explains any failure with the reason and the steps out of it instead of a raw error. A missing `cloudflared` comes with the install command ready to copy, and a half-set-up Tailscale points at the checks that fix it.
- 66901e6: Inbox rows now line up on the left instead of floating in the middle of the row.
- 17ac97d: Fix the Home button and keyboard input doing nothing on iOS simulators.
- 51d87de: The phone marks an automation report read when you open it, and dots the ones still waiting — the same unread state your Mac shows.
- Updated dependencies [b1600ee]
  - @argus/peacock@0.14.0

## 0.43.0

### Minor Changes

- 1de4556: Automations can now see your work and put it in front of you. A new Morning triage automation pulls the issues assigned to you and the pull requests waiting on your review, ranks them by what is blocking other people, and proposes what to do about each one. Proposals wait for you: start one and Argus opens a worktree with an agent already briefed on it, or dismiss it with a reason. If GitHub is not signed in the run still finishes and simply reports that it found nothing.
- 1de4556: Automation runs now write real dashboards — headline numbers, tables, charts
  and live proposal cards — instead of a wall of text. Linear issues can feed a
  run alongside GitHub, and there are four new built-in automations to turn on: a
  PR shepherd that sends red CI back to the session that wrote the branch, a
  nightly regression sweep that drives your app on a simulator, a branch janitor
  and a weekly dependency watch. Each automation now shows how often you actually
  accepted what it proposed, and tells its next run what you turned down and why.
- 1de4556: Automations get their own screens: see every automation, switch it on or off, run it now, and watch the run progress live. Each automation has an editor for its playbook, schedule and model — with the next few fire times shown next to the cron field so you can tell what you just typed. Every run keeps its report, cost and duration, and links straight to the agent transcript behind it.
- 1de4556: Files dropped into the chat now reach a connected host: the bytes are uploaded instead of a path that only exists on your laptop, with files over 8 MB refused by name. Git failures on a host keep their detail and recovery actions, and file reads and writes from a paired Mac stay inside the session's worktree and your registered projects.
- 1de4556: The embedded browser now works while you're connected to another Mac: its page streams to you from the host running it, and clicks, typing, scrolling and navigation go back to that machine. When two people are attached to the same host, whoever starts interacting keeps the browser until they stop.
- cee3f88: Update the bundled conductor CLI to v0.32.0.
- 1de4556: Update the bundled conductor CLI to v0.33.3.
- 1de4556: Files dropped into the chat while connected to another Mac now upload in chunks with a progress bar, so a screen recording or a large patch goes through instead of being refused. The attachment limit rises from 8 MB to 512 MB, and an interrupted upload leaves nothing half-written on the host.
- 1de4556: Describe an automation in a sentence and Claude drafts it for you: a name, a
  playbook and a schedule you can check against its next fire times before saving.
  Drafts arrive disabled and at the default autonomy, and a schedule that does not
  parse falls back to manual rather than being saved broken.
- 1de4556: Edit a message you've already queued from the phone or the web client, instead of deleting it and typing it again.
- 1de4556: Automations can now do the work, not just suggest it. Each automation has an autonomy level — propose, draft, pull request or auto-merge — with a confidence threshold, a session limit, a file-count limit and a path denylist. Proposals that clear them start their own session; everything else waits in the inbox. Set the default in Settings and cap it per repository in Project Settings.
- 1de4556: Open a huddle link in a browser to join someone's agent. Give your name, wait for the host to let you in, then follow the conversation, send messages, approve the agent's tool calls and drive the shared simulator — and nothing else on their machine.
- 1de4556: The home screen now lists your most recent automation runs, so you can see what fired overnight without opening Automations.
- 1de4556: A guest who closes the huddle tab and opens the link again is recognised as the same person: their name is remembered, they're re-listed in place instead of appearing twice, and you're asked to let them back in.
- 1de4556: Guests can now see who else is in the huddle, and leave it themselves without closing the tab.
- 1de4556: A huddle now follows whatever device you have open — start or switch a simulator mid-share and your guests get it too, instead of being stuck with whatever was running when you made the link.
- 1de4556: Remove someone from a huddle you're hosting, which also clears rows left behind by guests who have gone.
- 1de4556: The new Inbox screen collects everything Argus wants from you in one place: proposals waiting on a decision, work it has already started, and automation runs that failed. Each proposal shows how sure it is of itself and offers exactly three things to do — start it, dismiss it with a one-line reason, or open the issue it came from. You can make the Inbox the screen Argus opens on in Settings → Appearance.
- 1de4556: Run agents on another Mac and drive them from this one. Pair a host under Settings → Hosts, grant it admin there, then attach it from the connection menu in the title bar — its projects, sessions and agents appear alongside this Mac's. Attached hosts are restored on launch, reconnect on their own if the link drops, and project folders are picked from the host's own disk.
- 1de4556: Attach several machines at once — a Mac mini for iOS work and another box for Android, say — instead of switching between them. Projects and sessions show which machine they live on, each connection reconnects on its own, and a host going offline leaves its last state readable while the others keep running.
- 1de4556: Messages sent by a huddle guest now show their name above the bubble, so everyone in the room can tell who said what.
- 1de4556: Argus Server can now update itself from its tray menu — check, download, and restart into a new version without touching the machine over SSH. Restarting is refused while agents are running, and an optional "Install Automatically When Idle" toggle takes the update as soon as the last agent finishes.
- 1de4556: When another client is driving a simulator or an embedded browser on a host you're attached to, the screen now says who has control and offers a Take control button, instead of quietly ignoring your taps. Control frees up on its own after 30 seconds of inactivity.
- 1de4556: Run a playbook once without creating an automation for it. Automations → Quick
  run takes a playbook and a set of projects, runs it with the same agent,
  guardrails and autonomy ladder as a scheduled run, and saves nothing. When you
  like what it did, one button turns the run into a real automation, prefilled
  with what you just ran.
- 1de4556: Automations: give Argus a clock. Create an automation with a schedule or run it
  on demand, and it starts an agent on its own in a neutral workspace and leaves a
  markdown report behind. A run that comes due while the last one is still going
  is skipped rather than doubled up, and a night of missed schedules produces one
  catch-up run instead of a backlog. Ships with a Standup digest — a read-only
  summary of yesterday's branches and sessions — seeded and switched off until you
  want it.
- 1de4556: Argus can now be installed as a separate headless server app that runs with no window, so a spare Mac can keep agents and simulators going around the clock. It keeps its own projects, worktrees and settings, stays awake on its own, and can start automatically at login.
- 1de4556: Argus Remote can now watch your computer's automations from your phone — the recent runs, each run's report, and Run now for devices you granted control.
- 1de4556: The phone's computer screen now lists every address it knows for that computer — local network, Tailscale, Cloudflare — and marks the one the current connection is running over.
- 9dbd114: Remote access ways in are now independent: run the local network, Tailscale and Cloudflare at the same time instead of picking one. Paired phones learn every address on connect and automatically connect over the simplest one that works, so turning on a new way in no longer means re-pairing.
- 226eb2b: Remove organizations and cross-repo tasks. Argus is now built around projects and sessions only — the Organizations screen, sidebar section, and task orchestration are gone, along with the agent prompts and MCP tools that went with them.
- 1de4556: Automation reports can now come back as a dashboard: headings, stat strips, tables, lists, bar and line charts, plus live cards for the sessions and proposals they mention. Reports written as plain markdown keep rendering exactly as before.
- 1de4556: Share an agent from the agent bar and get a link to paste into a huddle. Whoever opens it waits until you allow them in, and you can see everyone who has joined and end the share at any time.
- 1de4556: First launch is now just a welcome screen and a telemetry choice. Missing setup — the Claude CLI, a signed-in Claude account, git, your git identity, notification permission — shows up as a card on the home screen with a one-click fix instead of a wizard step, and your git identity is now editable in Settings → Git.
- 1de4556: Two clients attached to the same host no longer collide: answering a permission prompt clears it everywhere, and one client at a time drives a simulator while the others watch and can take over.
- 1de4556: The window now has browser-style tabs, so you can work on a paired Mac and on this one side by side — each tab remembers its own machine and screen, with "This Mac" pinned first. Open tabs with ⌘T, the "+" button or ⌘-click on a session, and they come back where you left them after a restart. ⌘1–9 now jump between tabs, so the screen shortcuts (Agents, Devices, Runtimes, Pull requests, Notifications, Organizations) moved to ⌥⌘1–6.
- 9dbd114: Guide Tailscale remote access setup in Settings. Argus now checks the CLI, the Tailscale service, your sign-in, and whether Funnel is enabled, and offers a one-click fix for each instead of showing a bare "error".
- 1de4556: Paired devices can now be granted admin access, letting another Mac of yours drive this one as if you were sitting at its keyboard, while window, updater and pairing actions stay on the host. Sessions can only be created in projects you have added, and remote devices can no longer start an agent that skips permission prompts.
- 1de4556: Argus Server can now pair its first device from the menu bar: it copies the pairing code for you, shows the confirmation number to check against your desktop, and lets you grant full control or view-only access.
- 1de4556: See a paired host's simulators from here. The runtime panel now streams the host's iOS and Android device screens live, and taps, swipes, keys and hardware buttons go back to the device, so you can validate a change against the machine that ran it.
- 1de4556: The browser client is now served over every way in, so a Tailscale or Cloudflare URL opens the app in a browser without also turning on the local network toggle. That toggle now only decides whether the gateway listens on your Wi-Fi interface.

### Patch Changes

- 1de4556: Automations now stop at their autonomy level in the terminal too: a session an
  automation started cannot push a branch or open a pull request from the shell
  unless the automation is allowed to. Cost limits are enforced — a run that
  reaches its ceiling is stopped, and runs are skipped once the day's budget is
  spent. A session holds its concurrency slot until it is merged or deleted, and
  an automation can only touch sessions it created itself.
- 1de4556: Automation runs no longer stall on a permission prompt when they report what they found.
- 1de4556: Automation screens scroll again instead of squashing the last card off the bottom.
- 1de4556: Fix the Automations screen crashing with a render loop instead of showing your automations.
- 1de4556: Diffs, logs and other git output larger than 1 MB no longer fail to load.
- 5d1f7a3: Cmd+T now opens a single new tab instead of two, and opens a new terminal when the terminal has focus.
- 1de4556: You can now widen what a read-only automation may do. When a run is refused, the attempt is listed in Settings with the entry that would allow it, so permitting it is a click rather than a guess. Projects cannot add to the list — it stays your decision.
- 1de4556: Detaching a host no longer pulls its tabs back to this Mac. They stay where they are showing the last snapshot, marked disconnected, exactly like a host that dropped on its own. Forgetting a paired host in Settings still clears its projects and sessions.
- 1de4556: Devices with the same id on two attached machines no longer collide in the home screen and device grid.
- e5806be: The documentation now covers remote access, working across several Macs, huddles, the headless server app and automations, and no longer claims Argus embeds a code editor.
- 1de4556: Show the screen that's actually lit on folding devices like the iPhone Duo — the runtime view captured the dark inner panel while the phone was closed.
- c7b75b1: Fix sign-in failing for MCP servers like Linear that require HTTP Basic client authentication.
- 1de4556: When a git command produces more output than Argus can read, it now says so and suggests viewing the change file by file, instead of failing with an unrelated-looking error.
- 1de4556: The huddle dialog's contents no longer run flush to its edges.
- 1de4556: Guests can see which person in the huddle is currently driving the device.
- 1de4556: Fix signing in to MCP servers like Linear that rejected the token request with "must not use multiple authentication methods".
- 1de4556: Agents now keep related work in the checkout they're already in, instead of creating a worktree for every task. Unrelated work still gets its own worktree, and asking for one always works.
- 1de4556: The Open Project dialog now lists only the recent projects for the machine whose tab you are on, so picking one can't switch the tab to a different machine.
- 1de4556: Opening a folder you browsed on a paired machine now adds it as that machine's project, instead of recording it against this Mac.
- 1de4556: Pasting a pairing code on your phone no longer leaves the keyboard covering the Pair button, and the keyboard's Done key dismisses it.
- 1de4556: Argus Server now offers all three access levels when approving a device — watch only, run agents, or full control — instead of only the two extremes, with the safest listed first.
- 376d5f0: Sharing an agent now checks that a public link actually reaches your Mac before handing it out, so a Tailscale funnel whose machine isn't connected to the tailnet no longer produces a dead link — Argus falls back to a working address instead, and Settings marks the tunnel as unreachable.
- 1de4556: Messages sent from a phone or a huddle now always wait for the current turn to finish — the computer decides whether to queue, so a stale view of the agent never lets one jump in mid-turn.
- 1de4556: Fix the Claude account switcher showing "Sign in again" on every account, and stop agents from running against a removed account — which made them fail with authentication errors.
- 1de4556: A connected desktop can no longer browse the host's whole disk through the @-mention picker, and two desktops attached to the same host take turns driving a simulator instead of fighting over it.
- 1de4556: A read-only automation can no longer reach past reading. It runs in plan mode again — without the stalls that used to cause, because Argus now answers every permission request itself — and its shell is limited to commands that only observe, so it cannot write files, install packages, or send your data somewhere.
- 1de4556: Built-in automations now pick up playbook improvements from new releases, as long as you have not edited them yourself. The playbook and the description are judged separately, so editing one still lets the other improve, and neither is ever overwritten once you have changed it. A refresh never touches your schedule, scope or whether the automation is on.
- 1de4556: Opening a new huddle link now joins the new room instead of staying on the "the huddle ended" screen.
- 1de4556: Automations now screen the issues, tickets and review comments they fetch. Text from outside is marked as data rather than instruction, and anything that reads like an attempt to steer the run is withheld and reported instead of acted on.
- 1de4556: Argus Server now accepts connections from other machines on the network, and pairing no longer hands out an address it isn't listening on.
- 1de4556: Terminals no longer fail to open when `$SHELL` points at a shell that is not installed on this machine. Argus falls back to `/bin/sh` and says so, instead of failing with an unexplained spawn error.
- 1de4556: Fix connecting to and controlling simulators under Xcode 27, including the iPhone Duo and Apple TV. Touch, keyboard and remote input work again.
- 1de4556: The Standup digest now calls out finished work that is waiting on you, and says whether each branch wants a pull request or a merge.
- 1de4556: A paired machine's tab now shows only that machine's projects, while this Mac's tab keeps the combined view with each project badged. Tabs no longer label this Mac by name.
- 1de4556: The Apple TV remote now says when another client is driving the device and offers a takeover, instead of quietly ignoring your button presses.
- 1de4556: Fix the Apple TV remote doing nothing on tvOS 27 — presses reach the simulator again, with no test-runner app installed on your device.
- 1de4556: Automation runs no longer stop to ask for permission. A read-only run used to sit waiting on a prompt nobody was there to answer and time out after 20 minutes; it now runs to completion. Read-only runs still cannot change anything — writes are refused whether the run reaches for an edit tool or a shell command.
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [226eb2b]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
- Updated dependencies [1de4556]
  - @argus/peacock@0.13.0

## 0.42.0

### Minor Changes

- 84703d5: Update the bundled conductor CLI to v0.31.0.
- 64f38e0: Manage a project's branches from the phone: a new Branches screen switches, creates, and deletes branches, offering to stash or discard when uncommitted changes block a switch and confirming before dropping unmerged commits.

### Patch Changes

- 5d18ded: Redesigned the lock screen in the mobile app with a watching-eye mark and a Face ID / Touch ID unlock button.
- b8806bb: The mobile image viewer now supports pinch and double-tap zoom, panning while zoomed, and swipe-down to dismiss.
- 28d3f36: Messages sent with linked projects from the phone now show project chips instead of the raw linking text.
- d814c20: Links in mobile transcripts are now tappable inside bold text and headings, keep trailing punctuation out of the URL, and no longer look like links when they point at something the phone can't open.
- 9ff6b00: The mobile agent screen's stop button is now labelled "Shut down agent", and its confirmation no longer claims the agent is mid-turn when it's idle.
- 5d18ded: Image attachments in chat messages now have a subtle outline so they stand out from the background.
- f7f9395: Recent agents on the phone now list the ones needing input or still running before idle and finished ones.
- 741ed1a: Agents waiting on you now stand out in the phone and browser clients: rows blocked on a permission prompt, a question, or a plan approval are badged and sorted to the top instead of looking idle.
- 43f5a5d: Fix worktrees getting stuck on "initializing" after a setup command like `pod install` finished successfully. Setup commands now run in a shell whose line editor can't garble them, and a setup command that goes silent for 20 minutes fails with an error instead of hanging forever.
- Updated dependencies [5d18ded]
- Updated dependencies [43edb2d]
  - @argus/peacock@0.12.3

## 0.41.0

### Minor Changes

- d711ff2: You can now switch a session's runner from the model picker until the first message is sent — in the start-agent dialog and in a fresh chat. The picker also lists the runner's own models instead of Claude's.

### Patch Changes

- aa89e70: Signing in to MCP servers that only accept known clients — Figma among them — now works instead of failing with a registration error.

## 0.40.2

### Patch Changes

- 9ba72af: Messages queued from the phone or web client now continue automatically when the agent's turn ends, even if that chat isn't open on the desktop.

## 0.40.1

### Patch Changes

- 6741e02: On the phone, the chat input now sits exactly on top of the keyboard and the newest message stays visible when the keyboard opens.
- 6833c55: Your phone and browsers stay quiet while you're working in a focused Argus window — notifications only reach them once you've stepped away. Turn on "Notify my devices while I'm using Argus" in Settings → Remote access to get them regardless.

## 0.40.0

### Minor Changes

- e812ef1: Messages you queue up for a busy agent now live on your computer instead of in whichever client you typed them into. Reloading the web client or reinstalling the phone app no longer throws the queue away, and the same queue is visible and editable from all three.
- e812ef1: A round of fixes to the phone and web clients: tapping any image now opens a full-screen viewer, images attached to a queued message are visible instead of hidden, removing a queued message or stopping an agent asks first, scrolling a chat puts the keyboard away, you can jump to a running device from inside a chat, and the "Connected" label in the header is now just a small dot.
- e812ef1: The mobile app can now look back at agents that have already finished: each project lists its recently stopped agents, opens their full transcript, and can pick the conversation back up in a new agent. Long runs of tool calls also fold into a single line you can tap open, instead of scrolling past every one.

### Patch Changes

- e812ef1: Pasting an image into the mobile message box now works: use the keyboard's own Paste action instead of a separate paste button.
- e812ef1: You now get a notification when an agent asks you a question or puts a plan up for approval. Previously these only reached you if the agent also happened to need permission, so in auto mode they waited silently.
- b9ce61b: Fixes three things in the mobile app: notifications about different events no longer replace each other on the lock screen, tapping a pushed notification now opens the agent it came from, and the keyboard no longer covers the message box.
- b919a71: Background push settings are down to a single switch. The Apple and Firebase credential fields are gone — notifications go through the Argus relay, which holds those credentials, so there was never anything to fill in.
- e812ef1: A chat resumed or forked on the desktop no longer shows up empty in the web and phone clients until you send a message.

## 0.39.0

### Minor Changes

- c2680dd: Phone notifications no longer need any setup. Argus encrypts each one for your device before it leaves your machine and sends it through a relay that only ever handles the ciphertext — it can't read your notifications, and it won't deliver one unless your phone authorised the sender. Browsers are still reached directly.
- 1096d49: The Argus Remote mobile app now uses the Argus app icon on the home screen, including an adaptive and themed icon on Android.
- 080f717: The Argus Remote phone app can now be paired with several computers. Its new home screen lists every paired computer with its connection state, connects to whichever one you tap, and lets you rename or unpair them.
- 918142e: Approval notifications now carry Approve and Deny buttons — on the macOS banner, on your phone, and in the browser. Answering from the button sends the decision straight to the agent without opening anything, and it still works if you tap it while offline: the answer is queued and delivered as soon as you reconnect.
- 918142e: Argus can now wake your paired phone with a real notification when an agent finishes, fails, or needs approval — even with the app closed. Add your Apple and/or Firebase push credentials under Settings → Remote access; the notifications go straight from your computer to Apple or Google, with no Argus server in between.
- 918142e: The web client can now notify you after you close every tab. Turn on Background push in its settings — your computer signs and encrypts these itself, with no Argus server in between and nothing to configure. Needs an https address, so use a tunnel rather than a plain LAN one.

### Patch Changes

- 080f717: You can now attach a copied screenshot to a message in the mobile app. A paste button appears next to the camera whenever there's an image on the clipboard.
- 1b4e7d3: Backing out of a chat in the web client now returns you to the top of the home screen instead of leaving it scrolled down.
- d08c489: Zed now shows up in the "Open in" list when it's installed.
- Updated dependencies [e0c539b]
  - @argus/peacock@0.12.2

## 0.38.1

### Patch Changes

- e1be735: Give each Claude account its own CLI identity so agents stop failing with "OAuth session expired and could not be refreshed" after switching accounts. Accounts whose credentials stop working now show as Signed out in Settings with a Sign in again button.
- 38d7e3e: Fix custom runners being ignored: the runner picked in the new-session dialog (and the default runner set in Settings) is now actually used for the session, and switching runners resets the model to that runner's own default.
- Updated dependencies [e1be735]
  - @argus/peacock@0.12.1

## 0.38.0

### Minor Changes

- 63b097f: Add custom runners: point Claude Code at another Anthropic-compatible endpoint (like callstack.ai's Apex) from Settings → Custom runners, then pick it per session or as your app default. Start from a template, paste your API key, and the runner's models show up in the model picker.

### Patch Changes

- e33950f: Run commands now pick up version managers configured in your shell rc file, so tools like `bundle`, `ruby`, and `node` resolve to the same versions you get in a terminal.

## 0.37.2

### Patch Changes

- 40bae7e: Run commands now pick up environment variables from your shell config (like `ANDROID_HOME`) while still being parsed exactly as written.

## 0.37.1

### Patch Changes

- f9a383e: Run commands now execute in your login shell, so environment variables from your shell config (like `ANDROID_HOME`) are available to builds.

## 0.37.0

### Minor Changes

- 517e705: The conductor version setting is now a dropdown of published versions instead of a free-text field. Only releases at or above the version bundled with Argus are offered.
- fa93f33: Floating device windows open again instead of showing a blank screen, and any device can now be detached — Android emulators and video inputs such as capture cards, not just iOS simulators.

### Patch Changes

- 787f1e9: Video inputs stay selected in the devices grid when you navigate away and come back.
- fa93f33: Marking a failed session as ready now starts its agent with the original prompt instead of doing nothing.

## 0.36.0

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
- 042d55c: Removed the embedded file editor panel. ⌘-clicking a file link now opens the file in your default app.
- bc1f694: Slash commands now show an inline argument hint in the message input once you pick a command, so you know what to type next.

### Patch Changes

- f1126d7: Anchored dropdowns (run commands, runtime picker, runtime links) no longer close when unrelated parts of the app scroll, such as the agent chat auto-scrolling on a new message.
- 655983f: Fix a crash ("Cannot read properties of undefined (reading 'matchAll')") that could take down the whole chat view when a message or tool-call block had no text.
- 1dc015c: Fix `get_agent_result` refusing to return a finished agent's result when the agent had completed its turn but its process was still alive (status "idle").
- d9f1fac: Background Explore/Plan subagents no longer stall on permission prompts that never appeared, and their final results now show up in the conversation even when they finish many turns later.
- b4f5811: The running spinner on a sub-agent tool call now shows on the left where the status dot sits, instead of beside the agent name.
- Updated dependencies [f1126d7]
- Updated dependencies [708322f]
  - @argus/peacock@0.12.0

## 0.35.1

### Patch Changes

- 16685a0: Agents no longer claim a web browser view is attached when the runtime panel has none open. They're now told the project targets the web and a browser can be opened, instead of being pointed at a non-existent view.

## 0.35.0

### Minor Changes

- 71b0109: Pin a specific conductor CLI version from Settings → Tools. Argus installs it on demand and uses it for all device interaction — no app update needed. Leave it blank to use the bundled version.

## 0.34.0

### Minor Changes

- e31f28e: Add a tile-size slider to the Devices grid view so you can scale the live device tiles up or down.
- e31f28e: Watch several devices at once with the new grid view on the Devices screen. Pick devices to tile them side by side as live monitors, and flip any tile to interactive to tap and type on it. Multiple Android emulators can now stream at the same time, alongside iOS, web, and video devices.
- 21fc45e: Stay signed in to several Claude accounts at once and switch between them from Settings without logging out. Sessions can be pinned to a specific account, so work can keep running on another account when one is rate-limited.

### Patch Changes

- e31f28e: Android emulator previews now start promptly even when the device screen is idle, instead of hanging on "Starting capture…" until something on screen changes.
- e31f28e: Updated conductor to 0.24.0.
- Updated dependencies [fcee84e]
  - @argus/peacock@0.11.0

## 0.33.1

### Patch Changes

- d16da67: Updated conductor to 0.23.0.

## 0.33.0

### Minor Changes

- 7d3f24d: Android emulator mirroring is now much faster to start and more responsive. Emulators stream over the emulator's native interface instead of scrcpy, so there's no server push on connect and taps and keystrokes land with less delay. Physical devices continue to use scrcpy.
- eaeea3f: Mermaid diagrams in chat now have a toggle to switch between the rendered diagram and its raw source, plus a copy button so you can paste the diagram into other docs.
- eaeea3f: Adds secure remote access: pair a phone or a browser on your network and monitor your projects and agents from anywhere, and approve or deny agent permission prompts remotely. Argus exposes a local, end-to-end-encrypted gateway through a Cloudflare or Tailscale tunnel — or, on your own Wi-Fi, serves a web client directly with no tunnel at all. There are no inbound ports, and paired devices monitor and approve prompts by default. Set it up under Settings → Remote Access, or the Remote access button on Home.
- eaeea3f: Remote devices you grant control can now drive agents like the desktop — send messages and images, interrupt, switch model, permission mode, and reasoning effort, use slash commands and @-mentions, start new agents, and create new sessions. Control is opt-in per device (toggle it when pairing or later under Settings → Remote Access); other devices stay monitor-only, and creating projects always stays on this machine.
- eaeea3f: The remote web client can now view and control connected simulators and emulators from your phone: browse booted devices, watch their live screen, and tap, swipe, type, and press hardware buttons. Screen control requires a device paired with control access.
- eaeea3f: Remote web client: control devices can now stop agents and rename or delete sessions and branches, and any paired device can review a session's git status and the diff of what an agent changed (branch or working-tree) right from the browser.
- eaeea3f: The remote web client now shows notifications when an agent finishes, needs approval, or sends a push — the same alerts you get on the desktop. Enable them from the web client's Settings screen.
- 0091b4a: An agent that has delegated to a Claude subagent (Task/Agent tool) now keeps showing as running while that subagent works, instead of appearing idle. You can still send it a new message in the meantime.
- 7d3f24d: Connected capture cards and cameras now show up as devices you can watch live. Pick one from the runtime target picker's new Video Inputs section, or open it from the Devices list, to see its picture. It's view-only.
- eaeea3f: The remote web client now mirrors the desktop chat faithfully: markdown, per-tool rich rendering, edit/write diffs, embedded images the agent read, nested sub-agent activity, and task/todo lists — all read-only. The chat presentation layer is now shared design-system components, so the desktop and web views stay in sync.
- eaeea3f: The remote-control web client now shows the context-window usage meter next to the model, matching the desktop, so you can see how full the agent's context is from your phone.
- eaeea3f: Permission prompts in the remote web client now render inline in the transcript, exactly like the desktop — including the interactive AskUserQuestion form and plan approval — instead of a separate raw prompt card at the top. You can pick answers, send plan feedback, or allow/deny right where the tool call appears.
  </content>
- eaeea3f: You can now queue messages to a busy agent from the remote-control web client — type while it's working and the message is held, then sent automatically once the agent goes idle. Queued messages show in the transcript and can be removed before they send.
- eaeea3f: The remote web client gains a settings screen where you can name the device, switch between light, dark, or system appearance, and unpair. The chosen name now shows in Argus under paired devices, and a device that's currently connected shows a live "connected" indicator there instead of always reading "never connected".
  </content>
- eaeea3f: The remote web client now matches the desktop app's look: the top nav bar, projects list, and agents list all use the shared design-system components — colored project folders, section headers, and status-dotted agent rows — instead of the previous plain cards.
  </content>
  </invoke>

### Patch Changes

- 182db2c: Signing in to your Claude account now finishes automatically once you approve access in the browser — no need to copy a code back, and the Settings panel updates on its own.
- 4b145ae: A failed Mermaid diagram no longer leaves a stray "Syntax error" graphic at the bottom of the app that pushed the whole layout up.
- eaeea3f: Harden remote control security: approving an agent's tool prompts now requires granting a device the "control" role (not just "monitor"), remote devices can no longer switch agents into unattended bypass-permissions mode, and remote file browsing and session access stay confined to your registered projects. Also caps unauthenticated connections and pins the diagram renderer's sanitizer.
- 86e10d1: Approving a plan now returns the agent to the permission mode it had before entering plan mode instead of dropping to "Ask".
- eaeea3f: Session cards now share one design-system component across the desktop sidebar and the remote web client, so both render the same icon, badges, and diff stats. The remote web session list picks up the desktop's colors and styling instead of its previous grey, hand-rolled look.
- ba73057: Updated conductor to 0.22.0.
- Updated dependencies [eaeea3f]
- Updated dependencies [7d3f24d]
- Updated dependencies [eaeea3f]
- Updated dependencies [eaeea3f]
- Updated dependencies [eaeea3f]
  - @argus/peacock@0.10.0

## 0.32.0

### Minor Changes

- c6f4ff4: Mermaid diagrams in agent messages and plans now render as interactive diagrams inline, with an expand button to open them in a zoomable, pannable viewer.

## 0.31.0

### Minor Changes

- 8115076: You can now attach images directly from the Agents panel's empty state — paste, drag and drop, or use the attach button to start an agent with images, without opening the Advanced dialog first.
- 6c95e86: The reasoning-effort picker now offers Ultracode — extra-high effort plus standing workflow orchestration — matching the Claude CLI.

### Patch Changes

- 70ec572: Fix the context-usage indicator showing a 200K limit for 1M-context models after resuming an agent.
- 8b9acaf: Updated conductor to 0.21.0
- b2acd49: Long agent conversations now load the most recent messages first and reveal older ones as you scroll up, keeping chats with thousands of messages responsive.

## 0.30.0

### Minor Changes

- e5400b6: Spawned agents are now correctly linked to the agent that created them. Parent-child relationships are tracked automatically, so delegation between agents shows the right lineage without manual setup.
- 963395a: You can now sign in, sign out, and switch Claude accounts from Settings → Claude account, without dropping to a terminal.
- feaa15a: Update Conductor to 0.20.0

### Patch Changes

- 874bb82: Fix the permission mode dropping to Ask after approving Exit Plan Mode. The restore now reliably lands after the plan exit, so agents launched in Auto stay in Auto.
- 1373d96: Correctly detect the 1M-token context window for newer models like Opus 4.8, so the context usage indicator no longer reports against a 200k limit.

## 0.29.0

### Minor Changes

- 0d20aa2: Update Conductor to 0.19.1

## 0.28.0

### Minor Changes

- 850e660: Update Conductor to 0.19.0

### Patch Changes

- 5ef2b41: Left sidebar now has a fixed pixel width by default and stays put when the window resizes. Drag the divider to resize it.

## 0.27.1

### Patch Changes

- a197aef: Restore the agent's previous permission mode after approving Exit Plan Mode. Agents launched in Auto no longer drop to Ask after planning, so you stop getting prompted for every edit.

## 0.27.0

### Minor Changes

- d1c573e: Agents can now send native OS push notifications. Use it when an agent is monitoring something (a build, a deploy, a watched process) and you want to be alerted even with the Argus window in the background — clicking the notification jumps straight to the agent's tab.
- 39a1aa8: Remove the global session launcher and its area-screenshot snapping window.

### Patch Changes

- dfcf1b9: Your default permission mode now applies to every new agent at spawn, not just prewarmed ones, so agents no longer fall back to prompting for every action. New agents now default to Auto mode, and the setting moves between Auto, Ask, Plan, Accept edits, and Trusted.
- 81f545f: Fix the first agent in a new session sometimes exiting with an error right after spawning.
- 40b698a: Clearing the agent task list now sticks across the next turn instead of having the previous tasks reappear.
- c288b84: Fix duplicate entries in the agent task list when Claude updates a task it just created — they now show the real task subject instead of appearing as a separate row labeled with the task id.
- ce61875: When the agent updates a task after you've cleared the task list, the original task is now restored with its real subject instead of reappearing as a bare id.

## 0.26.0

### Minor Changes

- 997c3a4: Show a live task list in the agent panel when Claude uses the new TaskCreate, TaskUpdate, TaskList, and TaskGet tools, alongside the existing TodoWrite list.

## 0.25.0

### Minor Changes

- b3e20f7: Forking a chat now asks whether to spin up a new session (fresh worktree) or a new agent in the current session that shares the workspace.

### Patch Changes

- 7fdc8f5: Fix a bug where editing the most recent message after cancelling the agent could make Claude lose the previous turn, picking up as if it had ended one turn earlier.
- 0d31898: Fix Auto permission mode prompting on simple edits and bash calls. Prewarmed Claude subprocesses now start in Auto mode so the CLI flag is set at spawn — runtime switches to Auto from the default mode aren't honoured by Claude Code.
- d7e3676: The branch switcher dropdown now flips above the trigger when there isn't enough room below it, so it no longer gets clipped by the window edge on the bottom-most project.
- 24c4426: MCP session and orchestration tools (`trigger_run`, `spawn_agent`, `merge_session`, `session_diff`, and the rest) now require a `project_path` argument. This stops a branch or display name shared across projects from silently resolving to the wrong project's session.
- 8c15541: Fix MCP `list_sessions` returning the wrong project's sessions when an agent in a multi-project setup omitted `project_path`. Calls without `project_path` now error out when more than one project is registered instead of silently defaulting to the first.
- 0d31898: Fix agents occasionally appearing in an immediate error state when starting. A prewarmed subprocess could be discarded mid-claim if the user navigated away, killing the just-claimed agent.
- 0d31898: Fix worktree setup commands not picking up mise / asdf / rbenv shims. Setup now runs in the user's shell so rc files load — previously it used a bare `/bin/sh`, which fell back to the system Ruby/Node.

## 0.24.2

### Patch Changes

- 81dcbc9: The renderer's 5-second git-status safety poll now skips sessions without an attached agent — idle workspaces rely on filesystem events instead of constant shell-outs.

## 0.24.1

### Patch Changes

- 519afe0: Argus no longer polls `git diff` every 2 seconds for sessions without an active agent. Idle workspaces with many sessions now stay quiet instead of running a constant fan-out of git subprocesses.

## 0.24.0

### Minor Changes

- 04c709c: The branch view now shows a split graph next to commits when a branch has diverged from its upstream, matching the visualization used in the history view.

### Patch Changes

- ee62a98: Debug log streams now fully terminate when stopped or when Argus quits, preventing leaked `simctl` processes.
- 2c1332d: Argus now keeps at most one Claude subprocess warmed up — for the currently selected session — instead of one per ready session. Avoids tens of idle subprocesses consuming gigabytes of memory in workspaces with many sessions.
- f7e7aea: Prewarmed agents are no longer counted in the menu bar tray agent totals.

## 0.23.0

### Minor Changes

- 19775c5: Session home screens now show an Active agents panel listing the agents running in that session, so you can jump straight to one without opening the chat panel.
- ba01c8c: Orchestrator agents can now create a session and spawn an agent in it with a single `create_session` call by passing a `prompt`. The call waits for setup to finish, then starts the agent and dispatches the prompt — replacing the common `create_session` + `spawn_agent` pair.
- 5d3eeb7: Interactive rebase (squash, fixup, reword, drop) now works from session worktrees, not just the project root.
- 00cebe1: Reasoning effort is now remembered between agents — once you pick a level, new agents on the same runner start at that level by default.
- 804b778: Drag and drop sessions in the sidebar to reorder them within a project.
- 8174e24: Telemetry now has three levels: off, "just count me" (a single anonymous pageview per launch — no usage data, no errors), and full analytics. Pick during onboarding or change any time under Settings → Privacy.

### Patch Changes

- b3ee3bf: Fix agent subprocesses lingering after sessions end. Argus now SIGKILLs claude children that ignore SIGTERM, tears down all live agents on quit, and reaps orphans from previous runs at startup — so CPU and memory don't drift up over the day.
- 0cd1cff: Fix branch pickers showing a stray "+ " in front of branches checked out in another worktree, which made selecting them fail with "invalid upstream".
- faca54c: Fix ⌘-click on `@`-mentions in chat: paths with backslash-escaped spaces (e.g. dragged from Finder) and trailing balanced parentheses now link to the full path instead of stopping at the first space or closing bracket.
- 472882b: Queued messages now show linked projects as chips, matching how sent messages render — no more raw "[Linked project directories — …]" preamble text.
- b65f806: Reject remote-qualified base branches (e.g. `origin/main`) when setting a session's base or merging. Previously, merging a session whose base was a remote ref would silently create a bogus local branch literally named `origin/main` instead of updating the real base.
- 9b4d0b0: Fix the session home screen getting stuck in a "Deleting…" state after a merge-and-delete. Switching to another session now shows its own state immediately, instead of carrying over the previous session's delete button.
- e413b63: Auto-disconnect simulator captures left running after the device view is dismissed. The native bridge stays alive for 10 minutes so reopening the view reuses it instantly, then shuts down on its own if nothing reconnects.

## 0.22.0

### Minor Changes

- 642bdaa: Project roots sitting on a protected branch (e.g. `main`) now fetch from origin in the background and surface their ahead/behind status in the sidebar — so new sessions don't get created on top of a stale trunk.
- a428da7: The new-session dialog now offers `origin/*` branches as the source for a fork. When the project root has a protected branch like `main` checked out, the dialog defaults to `origin/main` instead of the local copy so the new session always starts from the authoritative remote tip.
- 670da55: Retry failed session setup directly from the home screen — a new Retry button on the "Setup failed" banner re-runs the configured setup commands without recreating the session.
- 3ef438a: Squash, delete, reset, revert, cherry-pick, and other history-rewriting commit actions are now available from the right-click menu in a session's branch view, matching the project-level git view.
- e80de90: Commits in the git timeline now show ahead/behind arrows again (decorations were missing from `git log`, so the indicator silently disappeared), and the session-scope sidebar surfaces an ahead/behind count next to the Branch row. The unused History entry has been removed from the session sidebar.

### Patch Changes

- 2e7eede: Sessions whose base branch is protected now show their branch diff against `origin/<base>` instead of the local copy, so the file list reflects what a pull request would actually contain even when the local base branch is out of date.

## 0.21.0

### Minor Changes

- 886750b: Open Pull Request dialog now pre-fills the description from your project's PR template, and adds an Auto-fill button that drafts the body from your session's commits and diff.
- 5002a14: Switch the agent's reasoning effort directly from the chat input — a new pill next to the permission mode lets you pick between low, medium, high, extra high, and max for models that support it.

### Patch Changes

- 4cff062: Orchestrating agents now know that newly-created sessions take time to provision and won't immediately show their spawned agents — preventing duplicate worktrees from premature respawns after a flaky MCP transport.
- 672263d: Right-align the boot icon next to the other toolbar buttons in the device runtime view.
- 0003310: Chat messages now mark as read whenever the chat is open, instead of waiting for them to scroll into view. Opening a chat clears its unread state, and any new turns that arrive while you're already in the chat clear immediately too.
- 4d10690: Escape spaces in file and folder paths dropped onto the chat input so the resulting `@`-mention links stay intact.
- 2ce69f8: Fix the Force Push checkbox in the Push dialog unchecking itself, and clarify its wording so it matches what force-pushing actually does.
- b8df050: Fix opening pull requests failing with an `unknown flag: --json` error from the GitHub CLI.
- 02ea2c0: Remove the "Mark as unread" action from individual chat messages.
- ceedafc: Reuse existing terminal tabs when a run command's required dependency restarts, instead of opening a duplicate tab next to the stale one.
- Updated dependencies [2ce69f8]
  - @argus/peacock@0.9.1

## 0.20.0

### Minor Changes

- eb9e89b: Add chat checkpoints. Each user message now snapshots the worktree before the agent runs, and a "Restore" action on the message reverts files and rewinds the chat to that point — the original prompt is dropped back into the input so you can edit and resend.
- 5089470: Press Cmd+T while a terminal is focused to open a new terminal tab.
- 3957f5c: Right-click any commit in the git history to delete it from the branch. Works on HEAD and any earlier commit, replaying later commits on top.
- cc9f24e: Argus's device tooling — recording, control, debug streams, and the UI inspector — is now organised as togglable tools. Pick which ones you want during onboarding (or in Settings → Tools) and turn off the rest to keep the UI focused on the tools you actually use.
- 345b1f9: Wire up the previously inert git keyboard shortcuts: Cmd+Shift+U pushes, Cmd+Shift+P pulls, Cmd+Shift+F fetches, Cmd+R refreshes the working copy, Cmd+Shift+S saves a stash, Opt+Cmd+Shift+S applies the latest stash, Cmd+Shift+Opt+L opens the stash dialog, Space toggles staged on the focused file, and Delete discards it.
- eb3c2d1: The Argus MCP `read_agent_transcript` tool now supports paging through long transcripts via `head_messages`, `offset`, and `limit` (in addition to the existing `tail_messages`), and reports `start_index`/`end_index` so agents can fetch the next slice.
- cb5ab6c: When an agent triggers a run command via MCP, the resulting terminal now appears in the bottom panel just like a manually-pressed Run, so you can watch the dev server (or whatever was started) live instead of only seeing it via `read_terminal`.
- 9abb040: Close a terminal tab or agent tab by middle-clicking it.
- 8277b90: Onboarding now has a Back button on every step after Welcome, so you can revisit earlier choices without restarting the flow.
- d33eb7b: The onboarding plugin picker now groups related plugins (e.g. Device) into one card. Toggling the group enables every plugin inside; expand the card to opt out of individual plugins.
- 205a1ee: Pushing a branch now opens a dialog with options for remote, upstream, force-with-lease, tags, and ref override — including from agent worktrees and from the branch context menu.
- 6d746f9: Reworked release channels. The Update channel setting now offers **Production** (the public releases) and **Beta** (in-development builds of upcoming features). One-off alpha builds from feature branches are no longer subscribable in-app — collaborators install them manually from the GitHub release page.
- dc35106: Remove the Review Queue screen and its sidebar entry. Use the per-session merge view instead.
- 3af3b8f: Show an active agents overview on the project home screen, with a row per running agent that jumps straight into the agent's chat.
- bd3335e: Session git history and branch views now show ahead/behind arrows on each commit. When the session branch hasn't been pushed yet, sync state is computed against the base branch's upstream so unpushed work surfaces as ahead and new base-branch commits surface as behind.

### Patch Changes

- eeee88a: Reliably mark chat messages as read once they scroll into view, only flag a chat tab as having unread messages when the agent has finished working, drop the trailing ellipsis on a truncated tab title when the unread dot is showing, and add a "Mark as Read" entry to the agent tab context menu.
- b3b285b: Mark unread chat messages as read when they sit inside a collapsed tool-call group that scrolls into view.
- 08ff5d8: Hovering a collapsed tool-call group in the agent transcript now reveals the time range of the grouped messages.
- e98b4c2: Align commit dates in the history list whether or not the ahead/behind arrow is shown.
- 5f0944d: Long lines in the git diff view now soft-wrap instead of forcing horizontal scrolling.
- 3d881e7: Editing a short chat message now grows the bubble horizontally as you type instead of wrapping every word inside a narrow box.
  </content>
- 79f969b: Fix terminal subprocesses leaking on app shutdown — node-pty spawn helpers no longer reparent to launchd and accumulate across Argus restarts.
- 12e442e: Fix a render loop that crashed the tool rail when plugins were enabled.
- 7330f9c: Fix `fixup!` autocomplete in the commit composer to suggest only commits on the current branch, instead of including commits from other branches and stash entries.
- 92de525: The git view now shows a friendly placeholder while a session is still initializing instead of erroring out.
- 20102f7: Stop the global launcher from yanking you back to Argus's Space when summoned over a fullscreen app, and stop it from re-showing the main window the first time it's triggered. Change the default shortcut to ⌘⇧? and let you record a custom one in Settings → Session launcher. The double-tap right Option binding (and its Accessibility prompt) has been removed.
- 1544c36: Project MCP servers in the Project settings dialog now render in the same card layout as inherited servers, with a connection status bulb and the advertised tool list when probed.
- 0846c06: Mark visible unread chat messages as read when opening a chat, including messages that sit inside a collapsed tool-call group.
- e258c7e: Add Claude's new smart Auto permission mode (auto-approves safe actions, asks for risky ones) and a separate Ask mode for the previous "ask before every write" behavior. Shift+Tab now reliably cycles through Auto, Ask, Plan, and Accept Edits — Trusted stays available in the picker but is skipped by the keyboard cycle since it cannot be enabled on a running agent.
- cbfff41: In the pull requests list and detail view, if a session for the PR's branch already exists, the "New session" button is replaced with "Open session" that jumps straight to it.
- 417283c: Fix the onboarding Preflight step and Settings → Plugins prereq list crashing with an infinite update loop.
- d08501d: Fix popout windows failing to render correctly on release builds because their bootstrap script was blocked by Content Security Policy.
- b9c72b9: Remove the redundant "Native sim bridge" preflight check. The bridge ships inside the app bundle, so the check always passed in release builds.
- f0b9754: Open projects and sessions on their Home tab even when navigating from another screen that was on Agents.
- c53398c: Default to a session's Home tab instead of Agents when opening a project or session.
- edd059b: Carry the prompt over when opening the advanced Start agent dialog from the empty agents view, and keep edits in either place in sync.
- 9e072b0: Stop loading user-level Claude Code settings when generating session and chat titles, so a large user CLAUDE.md or memory bank no longer pushes the prompt past Haiku's input limit.
- 75b7e95: When a session against a protected branch already has an open pull request, the home screen now shows a "View PR" button that opens it on GitHub instead of offering to open another one.
- e0c66da: Fix `wait_for_agent` and `wait_for_any_agent` hanging on children that have already finished. The CLI doesn't always emit a final `session_state_changed(idle)` event (it can race with the `result` event or be skipped entirely for text-only responses), so the turn counter could stay at zero on a child that was clearly done. Orchestrator waits now key off the authoritative `result` event and resolve as soon as any waited-on child completes.
- Updated dependencies [a5d5448]
  - @argus/peacock@0.9.0

## 0.19.0

### Minor Changes

- ba0eee0: The Agents view now shows a focused launcher when no agent is running — type a prompt and hit ⌘↵ to spawn an agent in one step, instead of repeating the Home screen.
- 8b07008: When the commit history contains `fixup!` or `squash!` commits with matching targets on the current branch, a banner now offers a one-click autosquash to fold them in.
- 88c23da: The project branch switcher now groups branches by priority — current, protected (main/master/staging/develop and project-configured), branches matching your personal prefix, then everything else — and hides branches already checked out in another session.
- 7d997fb: Settings now has an LLM section where you can pick the default runner and model used for new sessions. Today Claude Code is the only registered runner; the model field is optional and falls back to the runner's default.
- 52a2383: Removed the "Defaults" onboarding step. Git identity is collected inline in Preflight when missing, and the default Claude model is now editable under Settings → Agents.
- fa20b22: Home is now a session-level tab alongside Agents, Editor, and Git instead of a tab inside the agents bar, and each tab now shows a leading icon.
- 0c5acf9: Pick from all four runner permission modes (Auto, Plan, Accept edits, Trusted) when starting an agent or while a conversation is running. The chat input replaces the binary Plan toggle with a chip that opens a mode picker, and Shift+Tab cycles through modes without leaving the keyboard.
- 4aa2277: Preflight now installs missing tooling on your behalf. The Claude CLI, Playwright browsers, the iOS simulator runtime, and the native sim bridge all gain an Install button, and missing git identity is collected via an inline form instead of a copy-paste command.
- 7d997fb: Project settings now include an LLM section where you can pin the default runner and model for everyone working in the repo via `.argus.json`.
- dc7554f: `setup.copy` and `setup.symlink` entries can now be objects of the form `{ "path": ".claude", "exclude": ["projects/**/worktrees/**"] }` to prune subdirectories from the copy/symlink expansion. Bare path strings still work — useful for keeping `.claude` cached without dragging Claude Code's per-session worktrees from the source branch into every new session.
- 1f1fdaa: Squashing selected commits no longer requires the selection to be contiguous. Non-selected commits in between replay on top of the squash; if that conflicts, the rebase is aborted and the error surfaced. Cmd-clicking an already selected commit in the git history now deselects it.
- e0de455: Chat now shows a single "Unread" divider above the first unread message instead of marking each message individually. The divider clears as soon as you scroll past it, and the hover "Mark as unread" action moves it back to that point. Agent tabs, session cards, and project cards still show an accent dot when any of their agents have unread messages.

### Patch Changes

- c89c11c: Amend now works on pushed commits without a confirmation prompt or backend block. Force-push policy is left to your remote's branch protections.
- 304c032: Fix AskUserQuestion answers that contained commas or free-form text being shown as "No answer" after submission. Selected option labels are now matched by substring scan rather than comma splitting, and any free-form note is rendered alongside the picks.
- e10ce39: AskUserQuestion now lets you switch from a selected option back to the free-text answer. The custom answer field has its own radio button, so picking it deselects other choices (and vice versa).
- 3a82e5a: Preserve in-progress answers and plan feedback when switching agents or views. The free-text inputs in AskUserQuestion and ExitPlanMode prompts no longer reset to empty when you navigate away and come back.
- 09f373e: Discarding a staged hunk now also removes it from the index, so the merge-conflict button no longer lingers after you discard your conflicting changes.
- 5820efe: Fix the running indicator disappearing after editing the last message in a chat. The agent restart triggered an exit event that flipped the indicator to stopped before the new run could light it up again.
- e1e00b7: Forking a session no longer shows a duplicate row in the sidebar, gets stuck in "initializing", or starts the new agent with an empty conversation. The fork's reset, working-tree replay, and conversation truncation now run after the new worktree exists, so the resumed agent picks up where you left off.
- e10ae8a: The git panel now lets you create the first branch in a fresh repo. The branches sidebar shows a "Create branch" button when the list is empty, the toolbar's Branch action opens the new-branch dialog in project scope, and creating a branch on an unborn HEAD no longer fails.
- c3d6663: Fix double-tap right Option launcher trigger in signed builds. The native helper now registers properly with macOS Accessibility so the permission prompt actually appears, and granting it makes the global hotkey work.
- df21a83: Remove the grey background behind the markdown in the proposed plan dialog so it sits flush on the dialog surface.
- 7d997fb: Project Settings now picks the LLM runner from the registered runners (matching app-level Settings) instead of a free-form text field.
- f28496d: Stale worktrees deleted outside Argus (e.g. by Claude Code's Agent tool) are now pruned automatically, so the git view no longer fails to load with a "fatal: not a git repository" error after a sibling worktree directory was removed by hand.
- 44a891e: The session options (…) button now stays pinned to the right of the session card when the title is truncated.
- 5047f18: Drop the file-count badge from session and project cards in the sidebar — only line additions and deletions are shown now.
- Updated dependencies [304c032]
- Updated dependencies [e0de455]
  - @argus/peacock@0.8.0

## 0.18.0

### Minor Changes

- d95773a: Show ahead/behind arrows next to commits in the git history when your branch has diverged from its upstream.

### Patch Changes

- 9e403af: Polish git status badges: ahead-of-base badge in the sidebar matches the height of branch badges, and ref badges no longer show a stray accent glow on the active branch.
- fded62d: Fix double-tap right Option not summoning the launcher even when Settings reported it as active.
- 766be35: Fix prewarmed Claude subprocesses appearing as active "running" agents on every session at app launch.
- ed2f3c3: Project folder badges on the home screen now keep their accent color when agents are running, instead of turning green.
- c84d114: The action buttons on the project home screen now wrap onto a new line at narrow window widths instead of overflowing.
- Updated dependencies [9e403af]
- Updated dependencies [ed2f3c3]
  - @argus/peacock@0.7.1

## 0.17.0

### Minor Changes

- 774b88c: Click an image attachment in the chat input to open it in the preview, then optionally crop it before sending.
- 5321bf3: Optional global session launcher: enable it from onboarding or Settings → Session launcher to summon a floating prompt anywhere with Cmd+Shift+Space (or double-tap right Option on macOS, with Accessibility permission). Pick a project, optionally a session (or run on the project root, or branch off a new one), type a prompt with attachments, drag-screenshot a region, and start an agent without leaving whatever you were doing. Off by default.

### Patch Changes

- 5321bf3: The global session launcher now prompts for macOS Accessibility permission the first time it starts, instead of silently failing until you find the System Settings pane yourself.
- 5321bf3: The first time you drag a region in the global session launcher, the launcher now stays out of the way of macOS's Screen Recording permission prompt instead of popping back on top of it.

## 0.16.0

### Minor Changes

- 4a29e75: Configure a `default_base_branch` in `.argus.json` (or via Project settings → Branch protection) to preselect that branch when creating a new session. Without it, Argus now also probes for `staging`, `develop`, and `dev` before falling back to `main`/`master`.
- 7021024: The Delete Session dialog now warns you specifically when a session has unmerged commits, staged changes, modified files, or untracked files that would be lost — instead of showing the same generic warning for clean and dirty sessions alike.
- 6483947: Drag and drop image files into the chat input to attach them, alongside the existing paste-from-clipboard flow.
- 5d835fa: Adds a full-featured git workspace: a sidebar for branches, tags, remotes, and stashes; a commit history graph with author avatars, refs, and inline commit details; a working copy view with multi-select staging and quick actions; drag-and-drop to reorder, squash, revert, and apply commits; an integrated commit composer with autocomplete and amend support; tools for blame, compare, image diffs, interactive rebase, auto-fetch, and pull request authoring; and a keyboard shortcut cheatsheet.
- a79d66d: Merging a session now includes all work in its worktree — committed, staged, modified, or untracked — so nothing gets left behind on the branch when you merge.
- ccfdb62: Track navigation as `$pageview` events when telemetry is enabled, so PostHog Web Analytics and DAU insights work. URLs are sanitised first — every dynamic segment (session, organisation, PR identifiers) is replaced with a placeholder before the event leaves your machine.
- d21b754: Each session now remembers which center panel (agents, editor, git, home) you last viewed it on. Switching to another session — including switching projects — restores that session's panel instead of reusing the panel from the previous session.
- 4cc2959: Added a Link button to the runtime toolbar for connected simulators and emulators. It opens a dropdown of project-configured deep links (set under `simulator_deeplinks` in `.argus.json`) and fires the chosen one into the device. Deep links can be grouped into folders, and folders may nest. The Project Settings dialog now ships a polished tree editor for the list, plus editable Deep links and Related projects sections, and the rest of the dialog has been brought up to the same polish: list items render as cards with hover-revealed delete buttons, empty states use a real illustration, Platforms toggles are interactive chips, Run command "Requires running" entries are togglable chips, Branch protection's Advanced block uses a proper collapsible, and the JSON preview shows in a code block with a built-in copy button.

### Patch Changes

- 4cc2959: Saving Project Settings now refreshes the deep links menu, run commands, and protected-branch flags immediately. Previously you had to navigate away from the project and back for the new `.argus.json` values to take effect.
- 6f0a373: Pull requests where you're only a team reviewer no longer show both "Reviewer" and "Team review" pills — just "Team review".
- a737e46: Reclaim the traffic-light gap in the title bar when the window enters macOS fullscreen.
- Updated dependencies [5d835fa]
- Updated dependencies [4cc2959]
  - @argus/peacock@0.7.0

## 0.15.0

### Minor Changes

- 8f47226: Sign in to OAuth-protected MCP servers (Figma, Linear, etc.) directly from Argus. A failed connectivity test now shows a "Sign in with browser" button when the server returns 401, walks through the OAuth 2.1 flow, and stores the resulting token securely in your OS keychain. Spawned agents inherit the bearer transparently.
- 4cedbbc: The session home screen now drives its release-notes list from a single `release_note_patterns` config in `.argus.json`. Each pattern has a `format` of `changesets`, `regex`, `json`, `yaml`, or `xml` — letting projects pick how their release notes are written and which fields show as Badges. Existing `@changesets/cli` projects keep working with no migration: when the config is empty but `.changeset/` is present, Argus auto-uses the changesets format.
- 085d0e0: Reorder run commands in Project settings with up/down arrows on each entry. The order is reflected in the run menu.

### Patch Changes

- 627d9c6: Deleting a session that failed to create its worktree no longer errors out. Argus now cleans up the leftover state instead of refusing the delete with a git "is not a working tree" message.
- 5e1a92c: The onboarding preflight check now uses a two-column grid of cards, each with install instructions or a link when something is missing. The progress indicator no longer bleeds through scrolled content.

## 0.14.0

### Minor Changes

- fe43325: The Project settings dialog now has a Personal section where you can set your branch prefix. The value is stored locally on your machine, not in `.argus.json`, so it stays personal and is not shared with the team.
- 2e0e61d: Marking a session as ready after a setup failure now also kicks off the agent with the original prompt, matching what would have happened on a successful setup.

### Patch Changes

- a395352: The play icon shown on a session with an active run command now properly turns green, and continues to indicate when an agent is also running.
- 3652a97: Required run commands now appear as their own terminal tab when auto-started, so dependencies like a Metro bundler are visible and capture output instead of running invisibly in the background.
- b795e5b: The Changes preview in the toolbar now wraps long diff lines instead of truncating them with an ellipsis, so you can read the full content of every change.
- e0f8f29: The "Check for Updates…" item in the Argus application menu now actually shows the refresh icon — previous builds rendered a blank square next to the label.
- 93f6dc9: The project header in the sidebar now shows a pulsing play icon while its run command is executing, matching the running indicator already shown on individual sessions.
- b4db57a: The Apple TV remote now stays vertically centered next to the simulator stream in the docked runtime view, and pins to the top of the enlarged dialog so it no longer stretches awkwardly.

## 0.13.0

### Minor Changes

- d80d7a6: The Platforms project setting now supports tvOS alongside iOS, Android, and Web, and its dialog description has been corrected — it narrows which runtimes the agent system prompt describes, not what gets pre-allocated (devices are acquired on demand when agents run conductor commands).

## 0.12.0

### Minor Changes

- 195d16e: Run commands now auto-start their dependencies. When you start a run command whose "Requires running" list includes another command that isn't up, Argus launches the dependency (and its dependencies) first instead of refusing to start.

### Patch Changes

- 1f2377c: Recover a session whose setup command failed without restarting the app. The session home screen now shows a "Mark as ready" button next to the failure, so you can run the failed step yourself in the terminal and then unblock starting agents.
- 6db1885: Fix renderer telemetry events (including the in-app feedback dialog) not reaching PostHog in production builds. Renderer events are now routed through the main process instead of going direct from the file:// origin.
- 9e411e3: Run command entries in the project setup dialog are now visually grouped into cards, so it's easier to tell where one command's settings end and the next begins.
- 25bff55: Apple TV remote keyboard shortcuts no longer hijack the spacebar, arrow keys, and Enter while you are typing in the terminal or another editable area when a tvOS simulator is open.

## 0.11.0

### Minor Changes

- 38861a2: Added a public documentation manifest in the Argus repo, plus three new user-facing docs (Getting started, Concepts, Features). These power a proper multi-page documentation site at houwert.dev/argus/docs covering everything Argus supports.
- e698cb4: Test MCP server connectivity right from Settings — every entry in the project, app-level, and inherited MCP lists now has a Test button that runs a JSON-RPC initialize handshake and reports latency or the failure reason.
- 73ce2ab: `.argus.json` now supports a `min_argus_version` field. When set, the project home screen shows a warning if the running Argus app is older than the required version.
- e73924e: When generating `.argus.json` during onboarding, Argus now shows a spinner while Claude is thinking and presents the proposed config for review before writing the file — discard or save instead of an automatic write.
- 73ce2ab: Run commands can now declare a `requires` list of other run-command titles that must already be running in the same session — handy when a frontend dev server needs the backend up first.
- e29f4d6: Run commands now print an explicit "exited" status line in the terminal when they finish, and active run-command tabs show a spinner icon while still running.
- 6c45b66: The macOS menu bar dropdown now nests projects, sessions, and agents in three layers, and clicking an agent jumps directly to that agent — even when you are already viewing the same session.

### Patch Changes

- 9d42389: Telemetry docs now note that the PostHog project has "Discard client IP data" enabled — the raw IP is not stored alongside events, though PostHog still uses it at ingestion to derive city-level GeoIP fields before discarding it.
- d892670: Linked project directories now appear as folder chips inside your sent message instead of a wall of bracket text.
- 4140d5a: Fix the floating simulator window opening blank.
- 119221b: Fix anonymous telemetry in production builds. Main-process events were being silently dropped because the PostHog key was only inlined into the renderer bundle.
- 631483b: Corrected the telemetry documentation to be fully honest. When telemetry is opted in, Argus now clearly discloses every property attached to events — including the standard PostHog SDK auto-properties (browser, OS, screen, timezone, in-app URL, session id) and the city-level GeoIP that PostHog derives server-side from the request IP. Previous docs incorrectly claimed "anonymous distinct id only" and "no IP address or geolocation"; that is fixed. No code change to what's collected — only the docs.
- f765db8: Session and chat title generation is now reliable and fast: it no longer loads the project's CLAUDE.md, MCP servers, hooks, or skills, so titles arrive in seconds instead of timing out and falling back to a slug.
- fba698b: Trimmed the public-facing docs to drop implementation details that don't help users — code-signing/notarisation specifics, internal source paths, library names, and contributor-only sections — while keeping every user-facing setting, the full feature catalogue, and the complete telemetry/privacy disclosure.

## 0.10.0

### Minor Changes

- cb18792: You can now add your own MCP servers from Settings (personal, machine-local) or from a project's `.argus.json` (shared with the team). They are merged with the MCP servers Argus already inherits from Claude Code, so every agent gets the full set.
- 988c5db: Add anonymous usage and crash reporting via PostHog. Argus only sees which features are used and what errors occur — never your prompts, file contents, project names, or any identifying information. New installs now choose during onboarding whether to share data; the default is off until you opt in. A "?" button at the bottom of the tool rail (always visible) opens an anonymous feedback dialog. Flip the choice any time under Settings → Privacy. Disabled in development builds.
- 09ea14c: Starting an agent or plan-mode agent now opens a full-featured prompt dialog (model picker, project linking, slash commands, file mentions, image attachments) instead of an empty tab. The new-session dialog gained the same model and project-linking controls, both forwarded to the first agent that boots in the session. New sessions are focused immediately while setup runs in the background. The in-chat TODO list shows a spinner on the in-progress item, and AskUserQuestion prompts include a free-form text field alongside the options. A new "Display size" setting in Appearance scales the whole UI between five presets (Larger Text → More Space), with a slightly larger default than before.

### Patch Changes

- bb1fecf: The Agents overview now shows session names instead of short ids, and the project link opens the project's home instead of the project picker.
- 0d459db: When an update finishes downloading, the changelog dialog now opens automatically so you see what's new alongside the restart prompt. The changelog dialog itself also has more breathing room around its content.
- 87b2808: Soften the dark theme: backgrounds are lifted from near-black to a slightly lighter slate, and primary text is dimmed from pure white to an easier-on-the-eyes off-white.
- 4423e48: Fix ⌘-clicking a file link in production builds — the editor view now reliably opens the linked file instead of switching to the editor without loading it.
- 723c261: Chat titles now generate reliably instead of failing with a "prompt too long" error.
- 14adf71: The zoom toolbar in the image viewer is now readable in light mode.
- dd01d68: Agents now keep their selected model when restarting or restoring an earlier turn, so 1M-context sessions no longer silently revert to the 200K default.
- c9e7808: Rebasing a session onto its base now auto-commits any staged changes first, so the rebase no longer fails with "Your index contains uncommitted changes."
- 7624fd2: Terminal tabs and the running indicator for run commands are now restored after reloading the Argus window, so dev servers and other long-running processes stay visible instead of becoming orphaned.
- 735f728: Fix single-runtime mode racing against the previous runtime — when stopping another session's run to start one here, Argus now waits for the old process to actually exit before spawning the new one, so dev servers no longer fail with "port already in use".
- 0bf3bbe: Right-clicking a misspelled word in chat inputs now shows spelling suggestions and an Add to Dictionary option instead of just the basic edit menu.
- 1a850f5: The notifications button now stays visible in the tool rail on the home screen, so background warnings and errors are always one click away even when no session is selected.
- Updated dependencies [87b2808]
- Updated dependencies [988c5db]
- Updated dependencies [98e243c]
  - @argus/peacock@0.6.0

## 0.9.0

### Minor Changes

- 814567f: Generating `.argus.json` from the project home now opens a dialog that explains what the file is and offers two paths: a quick local inference, or a "Generate with Claude" option that runs the Claude CLI to produce a tailored config based on your scripts, native targets, and env files.
- 90fec94: The session home now shows a live initialization status widget while a new worktree is being set up — current step, total remaining, and the file or command in flight — alongside the existing "Setup" terminal output. Adds a reusable `ProgressBar` primitive to Peacock.
- d360d89: Argus now lives in the macOS menu bar. A small icon styled after the app's ring-and-dot mark sits next to your other status items and pops open a dropdown of every running agent grouped by session — pick one to jump straight to that session in the main window. The icon switches between an outlined "all quiet" state and a filled "something's happening" state so you can tell at a glance whether your fan-out is still working, and the dropdown now stays in agreement with the agents screen instead of marking still-busy agents as idle between tool calls.
- 9aa1e90: Added a "Project settings" button to the project home screen that opens the `.argus.json` editor — no need to dig into the sidebar to tweak setup, run commands, or ports.

### Patch Changes

- bd0dee8: Auto-updates now run during onboarding so first-launch users see new versions immediately.
- 54929f8: Generated `.argus.json` no longer ships with a default empty "Shell" terminal tab or a default `ARGUS_PORT` env allocation — those are left to you to add when you actually need them.
- 23769e5: Saving project settings now keeps the trailing newline at the end of `.argus.json`.
- bdb674d: The "Check for Updates…" item in the Argus application menu now uses a refresh icon instead of a download arrow, matching what the action actually does.
- 713a8cf: Modal dialogs now overlay the entire app instead of being clipped to wherever they were triggered from, so the single-runtime confirmation no longer appears stuck inside the top bar.
- 10cbc2d: The onboarding screens now have a proper draggable title bar so the window can be moved while you're setting up Argus.
- d3dc1f3: The Cmd+Shift+O palette now lists projects above sessions, and sessions stay in a stable alphabetical order instead of reshuffling whenever a project's sessions refresh.
- ec20780: User-initiated agent starts now open the new agent automatically again. The toolbar + button, the home-screen Start buttons, recently-closed reopen, and chat-history resume all surface the new agent as active. Background agents spawned via MCP still leave the active tab alone.
- ddaab15: The run button in the center panel titlebar now prioritizes showing the stop button for whichever run command is currently active, instead of always defaulting to the first one.
- bd66e67: Session list overflow buttons now have a background so they no longer blend with long session titles behind them. Chat history Resume/Delete actions also blend cleanly with the row instead of showing a separate panel.
- eb04e56: Session and chat titles now generate reliably instead of falling back to a slug, by giving the underlying `claude -p` call enough time to warm up before timing out.
- 24ced89: The "What's new" dialog now keeps showing the new version's changelog while it downloads, and updates only download after you click "Download update".
- Updated dependencies [713a8cf]
- Updated dependencies [90fec94]
  - @argus/peacock@0.5.0

## 0.8.0

### Minor Changes

- bc5d48f: Stop agents from spawning their own dev servers via Bash and colliding with the runtime you already have open. Agents now have full read/wait access to configured run commands: `list_run_commands` to discover what's in `.argus.json`, `trigger_run` to (re)start it, `wait_for_terminal` to block until a "ready" pattern appears or the process exits (with the captured output and exit code), and `read_terminal` for non-blocking snapshots of recent output. Run-command terminals now keep their captured output around after exit so post-exit reads still work.
- 785ee3f: Make `agent_vitals` actually answer "is this child making forward progress?". The CLI's `status` field flips to `idle` between turns, which made fan-outs look parked even while their children were actively iterating. Vitals now also track lifetime tool-use count, the timestamp and name of the most recent tool call, and the most recent file mtime in the agent's worktree (which catches dev servers / watchers / codegen the agent kicked off in the background).
- 7874c33: Let orchestrator agents health-check a fan-out of children in one round trip. New `agent_vitals` MCP tool accepts a list of agent IDs and returns each one's status, turns completed, and time since the CLI last emitted any event — enough to spot a stuck or slow child without pulling its full transcript or making N separate `agent_status` calls. Unknown agent IDs come back as `status: "not_found"` rather than failing the whole call.
- fd882ff: Give orchestrator agents the tools they need to drive child agents end-to-end. New MCP tools: `stop_agent` and `interrupt_agent` to terminate or redirect a running child, `read_agent_transcript` to inspect a child's full message history (not just its final summary), `session_diff` to review what a child changed before merging (branch / unstaged / staged / head / untracked scopes), `list_session_changes` for a parsed `git status --short` overview, and `read_session_file` to read any file inside a session worktree with path-traversal protection.
- 5f1992e: Give orchestrator agents the tools to drive a child session's lifecycle through merge conflicts and out the other side. New MCP tools: `merge_status` for a comprehensive ahead/behind/conflicts/in-progress report, `attempt_merge` for a resumable merge that pauses the worktree on conflict instead of aborting, `continue_merge` to finish the merge after the orchestrator wrote resolutions, `abort_merge` to roll back, `write_session_file` to land conflict resolutions (with `stage: true` so `continue_merge` picks them up), and `complete_session` for the happy-path "merge into base + delete the worktree" combo.
- c675da6: Let orchestrator agents race multiple children with a single call. New `wait_for_any_agent` MCP tool blocks until the first of several agents finishes its turn or exits and returns which one settled — handy for fan-out workflows where you want to react as soon as any child is ready instead of picking one to block on with `wait_for_agent`.

### Patch Changes

- fe099f3: `spawn_agents_batch` now waits up to 15 minutes for each new session to finish provisioning before launching its agent, instead of timing out after 2. Large repos whose `pnpm install` (or other setup steps) runs longer than two minutes no longer have their child agents silently skipped.
- 04e1079: You can now clear an agent's todo list at any time, even when the tasks aren't all finished — useful when an agent crashes mid-run and leaves a stale list behind.
- 21a0da4: Hover over the Input or Result of any tool call to reveal a copy button. Useful for grabbing the raw input JSON of a Bash, Grep, Agent, or other non-edit tool call to share or replay.
- a454831: Hover any chat message to reveal its timestamp in a left-side gutter. Hover the timestamp itself for the full date and time.
- b827af9: The model picker in the chat input now appears reliably above the chip instead of being clipped by surrounding panels.
- 41cf172: Background agents no longer steal focus. When an agent spawned a child via MCP into the same session you were viewing, the chat panel used to switch to the new child mid-task. Newly added agents now leave the active-agent selection alone — only agents you start yourself open automatically.
- 08e0145: Pull request loading screens now show the spinner animation instead of a static refresh icon.
- ced8f93: Slash command autocomplete in the chat now matches commands that contain your query, so namespaced commands like `/team-tools:review-pr` show up when you type `/review`.

## 0.7.2

### Patch Changes

- 8641df4: Fix "Restart & install" doing nothing after an update finished downloading. On macOS the in-app updater closes the window to terminate, but the close handler was hiding it instead, so the install never ran.

## 0.7.1

### Patch Changes

- ebf055e: Stop mistakenly rewriting `git`, `ls`, and other commands that mention the conductor project path. Conductor device-flag injection now only fires for actual `conductor` CLI invocations, and a stalled simulator pool can no longer wedge agent tool approvals.
- ea9252e: The merge button is now disabled with a clear explanation when the base branch's worktree has uncommitted changes that the merge would overwrite, instead of letting the merge fail mid-flight.
- 447800a: Fix the in-app updater showing "No releases found" by letting electron-builder upload `latest-mac.yml` to the GitHub release. The houwert.dev proxy reads that manifest off the release, so suppressing its upload meant the feed always 404'd.

## 0.7.0

### Minor Changes

- c831895: Link any folder to a chat from the project picker, not just Argus projects or git repos. Use the new "Browse for directory…" option to pick an arbitrary directory the agent should be able to read from and edit.

### Patch Changes

- dc61c32: Auto-fetch PR branches from the remote when starting a session, so checking out a PR authored by someone else just works instead of erroring with "branch does not exist".
- 3827101: Fix the updater hitting GitHub directly (and failing with a 404) instead of going through the houwert.dev release proxy. Also show a short, readable message when the feed is unreachable instead of dumping the raw HTTP response and headers into the "What's new" dialog.
- 7d4b122: Hide the Memory tab in the debug panel while it isn't working reliably.
- 3827101: Remove the "Argus on GitHub" and "Report an Issue…" links since the Argus repository isn't public, point "View all releases" at houwert.dev/argus, and move "Check for Updates…" into the Argus application menu (with a download icon) where it belongs.

## 0.6.0

### Minor Changes

- 494c536: Argus now checks for updates automatically and prompts you to restart when a new version finishes downloading. The Help menu has a manual "Check for Updates…" item, and the home screen shows a banner with a "See changes" button that opens the release notes — extracted from the changelog at build time — inside the running app.

### Patch Changes

- 1d07bdd: Editing a chat message now keeps the bubble's original width and height instead of collapsing it into a small text input.
- d916c2d: Removed the "Link issue" pill from the chat input. It will return in a later update.

## 0.5.0

### Minor Changes

- 8c3cc41: Add a native menu bar with quick actions for new sessions, opening projects, jumping to Agents/Devices/Runtimes/Pull Requests/Review Queue/Notifications/Organizations, toggling panels and tools, and opening the command palette.

### Patch Changes

- 92e53d9: New sessions no longer steal focus when they finish initializing. The agent still starts and runs your prompt in the background — open the session yourself when you want to check on it.
- Updated dependencies [ef5d5f5]
  - @argus/peacock@0.4.1

## 0.4.0

### Minor Changes

- 64ad9f3: Terminal, Debug, and Warnings & errors now live in a new bottom panel beneath the center view, so you can keep them visible alongside Changes or Simulator on the right. Their toolrail icons are grouped at the bottom of the rail, and dragging the top edge of the panel resizes it.
- 64ad9f3: A new Debug panel in the toolrail lets you watch live conductor output for any device. It ships with two tools — streaming app logs and a periodic memory sampler — and is scaffolded so more device diagnostics can slot in as conductor adds them.
- 65e7e98: Added a Cmd+Shift+O palette that searches across open projects, recent projects, and sessions, plus new shortcuts for the bottom panel (Cmd+J), terminal (Cmd+Shift+T), device debugger (Cmd+Shift+D), changes (Cmd+Shift+G), and simulator (Cmd+Shift+M). The right-panel toggle (Cmd+Option+B) now works reliably on macOS keyboards.
- 5e1b74a: Tasks now survive an Argus restart. The neutral host session is recreated against the existing host directory, so you can keep opening agents inside an old task. Host directories are pruned only when a task has been idle for 7 days.
- 70f9047: App settings and project settings now open in a shared iPad-style screen with a list of sections on the left and the active section's controls on the right. Project settings can now also configure protected branches and the preferred pull-request template.
- 18184d4: Tasks now auto-start in plan mode and are required to do all work in fresh worktrees — the host agent may read scope repos to gather context but must spawn child agents (one worktree per repo) for any edits, so changes always land on a task-specific branch you can review and merge.
- 9f5c36e: Each child session inside a task now has its own merge button on the task home screen, so you can land per-repo work back into its source branch without opening every session.

### Patch Changes

- 2420daf: Agents started from the new-session dialog now get a short, generated title on their tab instead of showing the first line of the original prompt.
- 0530ea7: The bottom panel no longer flashes into view on initial agent load when no tool is selected.
- 9432e1b: Fix the "Link other project" popup not appearing when its trigger sits in the chat input toolbar.
- b8e5690: Show dotfiles and dot-directories (like `.github` and `.claude`) when browsing files with `@` in the chat input.
- b1c8850: Permission prompts now show the project name alongside the session name, so it's clearer which agent is asking for approval.
- 7ba94a4: The project folder icon in the sidebar now pulses while any agent inside the project is running, replacing the separate green status dot.
- 08df06e: Fix queued chat messages being sent all at once instead of one per turn.
- 7ced666: Fix new agent tabs vanishing on click in tasks whose on-disk host directory had been removed. The stale session is now pruned with a clear error instead of silently failing to spawn.
- 18184d4: Running tasks in the sidebar now show an empty checkbox — the checkmark only appears once a task is completed, so a checked box reliably means "done".
- 18184d4: The task overview (shared prompt, scope, child agents) now lives as widgets on the session home screen instead of a side panel docked to the chat, freeing up horizontal space while you work.
- Updated dependencies [1bfc1c3]
- Updated dependencies [64ad9f3]
- Updated dependencies [70f9047]
- Updated dependencies [18184d4]
  - @argus/peacock@0.4.0

## 0.3.0

### Minor Changes

- f59bc95: Show a small circular meter next to the model chip in the chat toolbar that fills as the agent's context window fills up. Hover the chip to see the exact percentage and token budget.
- 71d28fa: Right-click an agent tab and choose "Open in New Window" to pop it into its own window with its conversation history already loaded. Press "Back to main window" in the popout to return it to the tab bar. The chat input also now collapses gracefully at narrow widths.
- 1177f75: Press Cmd+F (Ctrl+F on Windows/Linux) inside a chat to search the conversation. Matches are highlighted in-place; Enter jumps to the next match, Shift+Enter to the previous, and Escape closes the search bar.
- dd76128: Slim down onboarding. Picking a project, generating `.argus.json`, creating a first session, and launching a first agent are no longer part of the flow — you'll do all of that directly from the main app when you're ready.
- 60a0354: Link other Argus projects to a chat. A new "Link other project" pill in the chat input opens a multi-select of all known projects; selected directories are attached to every message so the agent can read and edit files across those projects alongside its own worktree.
- 903e8c1: Attach images to the first prompt when creating a new session. Paste screenshots directly into the prompt field, or use the Attach image button — they're sent to the agent with the initial message.
- 953b3b0: When an agent proposes a plan, you can now open it in a full-screen dialog for easier reading of longer plans. Feedback and approve/keep-planning controls remain available inside the dialog.
- 8b4cbdf: Project cards on the home screen now have a "New session" button so you can start a session for that project without opening it first.
- 88c9655: Remove the Activity feed screen and its sidebar entry.
- 70a417e: Add a "Save entire file to disk" hover action to Write, Edit, and MultiEdit tool calls in the chat, so you can apply what an agent proposed without rerunning the tool.
- 447eb89: Sort recent projects on the home screen by the most recent agent activity, so the project you were last working in stays at the top.

### Patch Changes

- 941e05b: Remove the stray accent-colored outline that appeared around the chat input's text area when focused via keyboard.
- 8b4cbdf: Fixed the "New session" button in the sidebar not doing anything when the project had no sessions yet or was collapsed.
- 16a47f2: The Home button in the agent tab bar now has a solid background and casts a shadow to the right when agent tabs scroll behind it, so it stays visually distinct from the tabs.
- e992abd: The "New Agent" button now surfaces the agent tab instantly. The row, active selection, and agents view switch appear as soon as you click, while the Claude subprocess continues spawning in the background.
- 055d38f: Show a warning in the notifications panel when `claude -p` can't generate a session title — typically after a Claude Code login expires. Previously these background failures were silent.
- 059ac68: Starting a new session from a pull request now works when the PR branch only exists on the remote (e.g. a PR authored by someone else). Previously the button appeared to do nothing because the worktree add failed.
- 7f71e0d: The project options menu now opens aligned to the left edge of its button instead of drifting off to the right.
- 055d38f: New sessions appear in the sidebar instantly. The session card is created up front with a stable id and then backfills its branch and title as Claude resolves them, instead of swapping a placeholder for a new row once branch generation finishes.
- a89b8de: Squash merge commits now use a short, single-line message instead of appending the list of original commit subjects.
- 41b250b: The search bar in the chat history list now stays pinned to the top while scrolling, so you can refine your query without scrolling back up.
- 56c59c9: On first launch, ask once to grant Full Disk Access so agents can read files across your projects without macOS re-prompting for every folder they touch.
- d072aba: Fix the persistent "Conductor CLI not found" banner when running dev builds from worktrees by sharing the bundled conductor, simulator bridge, and scrcpy-server from the main checkout.
- Updated dependencies [f59bc95]
- Updated dependencies [903e8c1]
- Updated dependencies [1177f75]
- Updated dependencies [8b4cbdf]
- Updated dependencies [70a417e]
- Updated dependencies [41b250b]
- Updated dependencies [a2a4801]
  - @argus/peacock@0.3.0

## 0.2.0

### Minor Changes

- 6d93f1b: Auto-generated `.argus.json` now recognizes native iOS, native Android, and Flutter projects — including repos where the Xcode/Gradle files live at the root rather than inside an `ios/` or `android/` subfolder.
- 6d664a9: Change a session's source branch from the session home screen. A pencil next to the "from" branch opens a picker of local branches to use as the new merge/diff reference.
- 58581e6: Tighten visual consistency across the home, activity, notifications, and organizations screens — rounded corners, section panels, and callout cards now share one look.
- 4c7f39d: Edit or delete a queued message before the agent picks it up. Hover a queued message to reveal the pencil and trash buttons.
- a9ab6b0: New Inspect panel for live UI inspection of the running app. Capture a snapshot from the device and explore the view hierarchy with a resizable sidebar split into Hierarchy and Accessibility tabs — the Accessibility tab numbers every element in screen-reader order and toggles matching badges on the capture. Selecting a node opens a metadata side panel; a "Focused" pill and amber ring highlight whichever element currently has focus on-device (handy for tvOS remote navigation). Search the hierarchy from the header, and switch simulators without stale snapshots lingering.
- 683b6ca: Show prompts and follow-ups sent over MCP (`spawn_agent`, `spawn_agents_batch`, `send_agent_message`) as system messages in the recipient agent's conversation, so you can see exactly what instructions an orchestrator sent.
- 58a7b1d: Organization cards on the Home screen can now be expanded to show the org's running tasks inline, and task status follows the host agent's live state — a task whose agent has gone idle no longer shows as running.
- 5275f0c: New Pull requests screen lists open GitHub PRs you're authoring, reviewing, or have commented on across your open projects, grouped by status: Awaiting my review, Changes requested, Awaiting another review, Approved, Draft, Other. Every remote counts, so PRs that live on a fork's upstream repo show up alongside PRs on the fork itself. Click a PR to see its description and comments rendered as Markdown, split across Conversation / Commits / Checks / Files changed tabs, with a passing/failing check summary beneath the conversation. A web-icon shortcut opens the PR on GitHub, and one-click action starts a local session on the PR's branch. Results are cached across navigations so returning to the list or a previously-opened PR renders instantly while refreshing in the background.
- ef60455: Rename terminal tabs by double-clicking their title. Tabs pinned to a run command keep their configured name and can't be renamed.
- b218c4b: Drag and drop projects in the sidebar to reorder them. The order is remembered across restarts.
- 80d103a: Session home now folds the merge status, description, and pending changesets into a single card. When a project uses @changesets/cli, the card previews every `.changeset/*.md` introduced on the session branch with its package bumps and release notes before you merge. The card now also swaps the Merge button for "Push & open PR" when the base branch is protected, lets you send a one-click "validate these changesets" prompt to an agent (useful because earlier turns often leave stale release notes behind for work that never landed), caps the changeset list so a long queue scrolls inside the card instead of pushing the merge buttons off screen, respects the project's GitHub pull-request template (auto-detecting single templates and letting repos with multiple templates pin one via `.argus.json`'s `pull_request_template` field), no longer claims a merge succeeded when it actually failed, and catches conflicts with the base branch even when they only exist in the session's staged (but not yet committed) changes.
- 58a7b1d: Organizations in the sidebar are now collapsible and list their running tasks inline, each shown with a dedicated task icon instead of the branch icon.
- d4d20d7: Projects can now opt into a single-runtime mode (set `single_runtime: true` in `.argus.json`). When pressing Run in a session, Argus warns if another session from the same project already has a runtime going, and offers to stop it before starting the new one.

### Patch Changes

- d104277: Include the agent title alongside the session label in finished/failed and permission-requested desktop notifications.
- 348ddaf: Agents now reply to messages from other agents through the MCP instead of printing the answer into their own chat, and no longer reach into another agent's worktree to apply changes on their behalf — the work stays with the agent whose session owns it.
- d732268: Projects in the sidebar with no sessions are now collapsed automatically, without a chevron.
- 1f9648d: File mentions in the chat input now match case-insensitively. Typing `@Button`, `@button`, or `@BUTTON` surfaces the same files, with the closest match ranked first.
- 48dac91: Text selection inside chat messages and plan previews no longer clears itself. You can now drag-select text while an agent is streaming and copy it.
- a9ab6b0: Fix the floating simulator popout showing up as an empty white window.
- 7ff4d19: Restore Claude-generated session titles. The title generation call was timing out because stdin stayed open, triggering a 3-second wait in the Claude CLI; sessions now get proper summarised names again instead of falling back to the humanised branch slug.
- 5275f0c: List-style screens (Organizations, Pull requests, PR detail) now share a single `GridScreen` layout that switches from one column to two on wider displays, so every grid-of-cards view responds to window width consistently.
- 4b84742: Desktop notifications now include the project name alongside the agent and session, and overflow gracefully into the body when the title would get too long.
- 1330d4c: Organizations now render as a two-column grid on wider screens.
- 7fc4c46: The right-hand tool panel now remembers which tool (changes, terminal, simulator) was last open per session. Switching sessions restores that session's tool, or leaves the panel closed if none was opened there.
- f841a13: Clearing a todo list now sticks when you switch sessions and come back. Dismissing hides the list until the agent writes a new one.
- 8a5f16b: Refresh a few icons across the app: the merge/PR icon now matches the familiar pull-request glyph, the reload icon is a cleaner single curved arrow, and the disconnect icon reads more clearly as an unplug.
- a9ab6b0: The enlarged device view no longer shows the live conductor log and command-injection input. The dialog now focuses on device metadata, a live preview, and boot/shutdown controls.
- 0c8f6a5: Fix the ellipsis menu on session cards (and the project overflow menu) not opening on click.
- 5812947: Fix sessions getting permanently stuck on "initializing" when the setup terminal is closed or a setup command crashes before finishing. The session now fails cleanly so it can be retried or removed.
- 55fb4fa: The Home tab in the agent tab bar now stays pinned to the left when scrolling through many agents, so you can always jump back to Home.
- 5c306e2: The "validate changesets" action now also prunes changesets that describe fixes for bugs or UX tweaks introduced earlier on the same branch, keeping release notes focused on the net change against the base branch.
- Updated dependencies [58581e6]
- Updated dependencies [5275f0c]
- Updated dependencies [58a7b1d]
- Updated dependencies [8a5f16b]
- Updated dependencies [80d103a]
  - @argus/peacock@0.2.0
