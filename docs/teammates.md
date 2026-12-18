# Teammates — agents that stay

An [automation](./automations.md) is a trigger and a playbook: it wakes up,
does its run, and is gone. A **teammate** is a named agent that stays around.
It has:

- **A name and a face** — a handle like `@ci-fixer`, a colour and a symbol.
- **A soul** — a short persona in Markdown, written by you: who it is, what it
  cares about, how it works. Every duty and conversation starts from it.
- **One memory** — the same `MEMORY.md` index and files automations keep, but
  shared by everything the teammate does. What a nightly duty learns, the
  conversation knows the next morning, and the other way round.
- **Duties** — ordinary automations it owns, each on its own trigger:
  schedule, signal, webhook or Slack.
- **Conversations** — talk to it directly, on the Mac or the phone,
  and come back to the same conversation later.

Teammates live at **`/teammates`**, listed like conversations: what you last
talked about with each, whether one is busy with a duty, and when it last did
anything. Pause or resume one from its menu, or with the switch in its
toolbar (in its settings on the phone).

---

## Starting one

**New Teammate** opens a gallery of starting teammates — CI Fixer, PR
Reviewer, Issue Triager, Dependency Bumper, Release Notes Writer, Flaky Test
Hunter, Standup Prep, Branch Janitor, Feedback Watcher. Pick one, choose the projects it looks
after, and it is created with its soul and its duties.

**Every teammate starts paused**, for the same reason every built-in
automation does: an agent that acts unprompted must be a deliberate choice.
Read its duties, then turn it on with the **Enabled** switch: in the
teammate's toolbar on the Mac, at the top of its settings on the phone. A duty that reuses a built-in automation's
playbook keeps taking that playbook's improvements until you edit it.

An automation you already have can become a teammate's duty: **Move to
Teammate** on its screen, into a new teammate named after it or into one you
have. Its memories move into the teammate's; a name that is already taken
keeps both, the moved one with a suffix.

---

## Talking to it

A teammate's page opens on its conversation: your chat with it, with the
Slack, Linear and teammate threads it was asked in shown as messages, each
with its thread one click away. Each conversation is one
agent in a folder of its own under the teammate, with the soul, the memory
index, the projects it looks after, its autonomy and a line per recent duty
run in its instructions — so "what did you find this morning?" works.

A conversation outlives the app. An idle one is paused like any other agent
and wakes on your next message; after a restart it picks the same
conversation back up from disk under the same agent id. **New Conversation**
starts a clean one; **Archive** stops one and takes it out of the list.

When a duty finishes with a report — or fails — the teammate tells you about
it in its newest conversation, in its own words: the verdict, what it found,
what was missing and what it would do next, with **Open Report** for the full
run. It sees the proposals and sessions in the report by title and links
them, so you can open or accept one from its message. Reply right there; it
has the report in front of it. Runs with nothing to report stay out of the
conversation, and a paused teammate doesn't report.

When a turn stops short, the conversation says why above the composer — a
spent usage limit (with when it resets), an account that needs signing in, the
agent quitting, or an error — with **Resume** to send it a "continue". A
conversation the host went down in the middle of (a crash, an update, a
restart) resumes on its own once Argus starts again; after two restarts in a
row on the same turn it stops trying and says it was interrupted by a restart.

Tell it to remember something and it saves a memory. Its memory page lists
them: read, edit, delete or add your own.

---

## From a chat

Type a teammate's `@handle` in any chat in Argus — a session, the Assistant or
another teammate's conversation — and the agent asks that teammate for you and
uses its answer in its reply: `@ci-fixer is this failure the flaky one?`. The
question shows in the chat as **Asked @ci-fixer**, with the answer, and in the
teammate's own conversation as a hand-off. The teammate doesn't see your chat,
so the agent tells it everything it needs, and it works at its own autonomy.
Paused teammates can still be asked; hand-offs count against the daily
automation budget, and stop when teammates are turned off in Settings.

`@handle` means a teammate only when it is exactly a teammate's handle, with no
`/` or `.` in it: `@reviewer.md` and `@docs/reviewer` are always files. Pick a
teammate from the `@` menu to be sure; it lists teammates above files.

In the front desk's conversation, a message that starts with `@handle` goes
straight to that teammate, as it does in Slack: Argus opens the teammate's
conversation with your message in it, and the front desk's conversation keeps
your message with a **Sent to @handle** line that opens it.

---

## From Slack

With [Slack connected](./integrations.md#slack), start a message to Argus
with the teammate's `@handle` — `@Argus @ci-fixer why is main red?` — and the
Slack thread becomes a conversation with it. It answers in the thread under
its name. On its page here the question shows up in its conversation, in time
order with everything else, with who asked it and a Slack mark; below it,
**N replies** opens the thread beside the conversation, where you can read
along and reply into the Slack thread. A thread with replies you haven't seen
is marked unread until you open it. When a turn stops short it posts why,
with a **Resume** button that picks it back up.

Each reply the teammate posts shows in that thread in Argus as it went out,
marked **Sent to Slack**. **Edit** it (right-click on the Mac and the desktop
app, long-press on a phone, the message menu on the web) and saving changes the
message in Slack too; **Delete** asks first, then removes it from both. If
Slack refuses — the message is gone, the app lacks the permission, or Slack no
longer lets the bot change it — Argus says so and leaves both copies as they
were.

### Argus, the front desk

Connecting Slack creates one built-in teammate, **Argus** (`@front-desk`). It
isn't in the gallery and answers every Slack message that doesn't start with
another teammate's handle (you can point those at another teammate, or back
at project sessions, per workspace in Slack's settings). It runs at
**Propose** and looks after every project: it answers questions directly —
what's in flight, whether someone is already on a ticket, where code lives —
and for a change request it picks the most likely project, says why in a
line, and proposes it. A channel's project and the default project reach it
as hints, not orders. Like every teammate it starts paused; that only
affects duties, and it has none, so it answers in Slack either way.

Argus only routes follow requests; it never follows, creates or changes
anything itself. Tag it in a Slack thread with "keep an eye on this" and it
passes the request on: "this" is the thread you tagged it in, or the link in
your message when there is one. A teammate named in the message gets it;
otherwise the one teammate already following something related — the same
thread or channel, the same pull request, its linked Linear issues or
projects, or a followed pull request's feature terms mentioned in the thread.
That teammate takes over the thread, follows the item on its own signal duty
and confirms there under its own name. Your own Slack message counts as you
asking it; anyone else's waits for you to accept, like any change you didn't
ask for. When no teammate or several follow related items, nothing is posted
in the thread: you get a message only you can see with a button per teammate
that has a signal duty, related ones first, and the one you pick gets the
request ("Sent to @watcher"). With no such teammate, the message says so and
links to New Teammate in Argus.

### Proposals become cards

A proposal from a conversation bound to a Slack thread is also posted in
that thread as a card with **Start**, a project menu and **Dismiss** —
allowed members only. After **Start** the teammate stays in charge: it hears
the session started and posts its link, hears again whenever the session
finishes a turn or stops, and tells the thread how it went. Keep replying in
the thread; it can check on or steer the session.

In a Slack conversation the teammate is told its replies land in Slack, and
to keep them short, in bullet lists rather than tables or headings, without
wide code blocks.

---

## From Linear

With [Linear connected](./integrations.md#connecting-linear), mention a
teammate in one of your own comments — `@ci-fixer why does login fail?` — and
within a couple of minutes it answers as a reply on that comment. Replies in
the same comment thread continue the same conversation, which shows up in its
conversation here like a Slack thread does.

Only comments you wrote count: someone else's comment never instructs your
teammates. Argus polls rather than receiving webhooks, so nothing needs to be
reachable from the internet.

---

## Asking each other

A teammate knows the others by handle and can hand them something that is
theirs: CI Fixer asking `@reviewer` to look over the fix it just drafted,
say. The one asked answers in a conversation of its own, listed on its page,
and the answer comes back to the one that asked.

Hand-offs are bounded: at most three teammates deep, never back round to a
teammate already in the chain, and not once the day's automation budget is
spent. The one asked works at its own autonomy — asking never raises it.

## Following and changing itself

Send a teammate a Slack thread or channel, a pull request, or a Linear issue
or project and ask it to watch it: it follows it on the duty it belongs to (its
only signal duty, or the one it names), with a reason and an end date, 14 days
unless you say otherwise. For a pull request it also stores the feature terms
people would use for it, and follows the linked Linear issues and their
projects. Its reply asks whether to look for feedback so far; say yes, or tap
**Catch up** on its follow line, and one run looks back over what already
happened there. See [Following](./automations.md#following).

Ask it to and it also adds or edits its own duties — their playbook, trigger
and extra instructions — and rewrites its own soul, so you never open settings
because a feature shipped. Its reply carries a line per change, "Now following
#checkout-feedback until 29 Dec", with **Undo**. A duty it adds is paused while
it is, and runs at its autonomy like every duty. It never changes its
autonomy, projects, guardrails, account, model or switch.

Only your own messages can change it. A request from anyone else — another
Slack member, someone's Linear comment, another teammate or a duty's report —
changes nothing and starts no catch-up: the teammate asks you in its conversation with you, with the
change ready, and applies it when you say yes. That check is Argus's, not the
teammate's judgement.

The gallery's **Feedback Watcher** is built for this: one duty following
feedback events, running once a day at 09:00, summarising feedback per feature
and proposing fixes in the Inbox.

### What a duty inherits

A duty that leaves its **runner**, **model** or **Claude account** at
**Default** follows its teammate's, read on every run, so pinning the teammate
to an account later reaches duties added before. A pinned run stays on that
account and never moves to another when its limit is hit. A duty guardrail
still at its default (run time, retrying other accounts, and so on) follows the
teammate's too, and the teammate's protected paths add to the duty's. Setting
one on the duty overrides the teammate; its editor shows what comes from the
teammate.

---

## How far it may go

A teammate's **autonomy** is a ceiling over everything it does. A duty runs at
the lowest of the app default, the teammate's autonomy, the duty's own and the
project's ceiling — the same [ladder](./automations.md#the-autonomy-ladder),
enforced in the same places. A conversation runs at the teammate's own rung:
at **Propose** it can read the projects, answer and remember, and it is
refused anything that edits, starts a session or publishes.

The ceiling is for the teammate acting on its own and for other people. When
**you** write to a conversation (in Argus, from your own phone, or from the
Slack account that owns the bot), that turn isn't capped: the teammate can
start, message and steer agents and sessions for you, in your default
permission mode (**Settings → Agents**), so with **Auto** it doesn't stop to
ask before each command. The next message from someone else, a duty report or
another agent puts the ceiling and the teammate's own mode back.

A teammate can work at a different level in some projects: each project it
looks after has an **Autonomy** menu right under its switch, **Default** or a
rung. That rung replaces the teammate's own in that project, higher or lower —
a PR Reviewer at **Propose** can still be at **Auto-merge** in one repository.
The app default and the project's ceiling still cap it, and so does a duty's
own level.

Every tool that acts on a project — `create_session`, `spawn_agent`,
`open_session_pr`, `review_pull_request` (approve, comment or request changes,
on anyone's pull request; needs **Pull request**) and `merge_pull_request`
(needs **Auto-merge**, and green CI when the guardrails ask for it) — is held
to that project's level. Only the conversation's own shell can't tell one
project from another, so it stays at the teammate's lowest level across them,
and `gh pr merge` is refused there altogether. See
[the model in one place](./automations.md#the-model-in-one-place).

To fix a contributor's pull request, turn on **push to existing branches** in
its guardrails: its sessions may then push to that branch (never by force)
instead of only their own.

A project can turn a teammate off by listing its handle under
`automations.disabled` in its project settings; its duties then drop to Propose in
that repository.

The teammate's switch is its duties' switch. Conversations keep working while
it is paused.

---

## Limits

| What                     | Limit                                            |
| ------------------------ | ------------------------------------------------ |
| Memories                 | 100 files, 8,000 characters each                 |
| Memory index in a prompt | 12,000 characters; past that it is cut at a line |
| Soul                     | 6,000 characters                                 |
| Conversations kept       | 200 per teammate, archived ones dropped first    |

Near the memory cap the teammate is told to merge and prune before it adds
anything. Nothing is summarised behind your back: memories are plain files
you own.

---

## Where state lives

Under your Argus home (`~/.argus`, or `~/.argus-server` for the
[server app](./server-app.md)):

| File                           | Contents                                  |
| ------------------------------ | ----------------------------------------- |
| `teammates.json`               | The teammates themselves.                 |
| `teammate-threads.json`        | Their conversations.                      |
| `teammates/<id>/SOUL.md`       | The soul — edit it here or in any editor. |
| `teammates/<id>/memory/`       | `MEMORY.md` plus one file per memory.     |
| `teammates/<id>/threads/<id>/` | One conversation's working folder.        |

A teammate's duties stay in `automations.json`, marked with its id.
Deleting a teammate takes its soul, memory and conversations; its duties go
too, or stay behind as paused, standalone automations if you choose.

---

## From your phone

The iPhone and Android apps list teammates at the top of Automations. Talking
to one, editing its profile, soul, duties or memory, and creating one from the
gallery need the **control** grant — a conversation spends the computer's
runner. A monitor-only device sees the list, the conversations and the
memory. A huddle guest reaches none of it.
