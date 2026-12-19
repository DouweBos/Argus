# Automations — Argus starting the work itself

Everything else in Argus starts with you clicking **Start agent**. An automation
is the exception: a persisted "when this, do that" object that fires on a clock,
looks at what work exists, and either tells you what it found or does it.

The intended shape of a morning: you open your laptop, Argus has already triaged
the issues assigned to you, already implemented the two it was confident about,
and is asking about the third.

Automations live at **`/automations`**. What they want from you lands in the
**Inbox** at **`/inbox`**.

---

## The pieces

| Thing          | What it is                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| **Automation** | The persisted object: a trigger, a playbook, the projects it may look at, and how far it may go.      |
| **Run**        | One firing. Each run gets its own session and its own agent, and produces a report.                   |
| **Signal**     | Work the automation is handed before it starts thinking — assigned issues, PRs waiting on you.        |
| **Proposal**   | One thing a run wants done. Either Argus starts it, or it waits for you in the Inbox.                 |
| **Report**     | What the run found, rendered as a dashboard. Written by the run's agent, not scraped from its output. |

A run is an ordinary Argus session with an ordinary agent in it — you can open
it, read the transcript and talk to it like any other. It just has no worktree:
it is a neutral directory, because the run orchestrates work rather than doing
it. The work it starts happens in real worktree sessions, one per proposal.

---

## Triggers

**Schedule** — a 5-field cron expression (`min hour dom mon dow`) interpreted in
an IANA timezone you pick, so a seeded `07:30` means half past seven where you
are, not in UTC.

Two behaviours matter more than the cron itself:

- **Missed fires coalesce.** A laptop closed over the weekend produces at most
  one catch-up run, never one per missed slot. There is no backfill queue.
  Catch-up is per-automation: a nightly regression sweep is stale by morning, so
  it skips; a Monday dependency report is not, so it catches up.
- **Runs never overlap.** A fire while the previous run of the same automation
  is still going records a `skipped` run with the reason, and the schedule moves
  on. Two agents in one place is not a thing to design for.

**Once** — a date and time, in an IANA timezone, at which the automation runs
a single time: "re-check this PR's CI tomorrow at 9", "try again after my plan
limit resets". It follows the same two rules as a schedule — a time slept
through runs late only with **catch-up** on, and a run still going turns it
into a `skipped` run — and then the automation pauses itself, whatever
happened. It keeps the time, so the history still says when it was for; pick a
new time and enable it to use it again. A time already gone cannot be armed.

**Signal** — no clock: it reacts as things happen. Every two minutes it asks
your connected sources what's new and runs when one of the events you picked
occurs:

| Event                | GitHub | GitLab | Linear | Fires when                                                      |
| -------------------- | ------ | ------ | ------ | --------------------------------------------------------------- |
| **New issue**        | yes    | yes    | yes    | An issue is opened in one of the automation's projects¹         |
| **New pull request** | yes    | yes    | —      | A pull or merge request is opened in one of its projects        |
| **Assigned to me**   | yes    | yes    | yes    | An issue or PR is assigned to you                               |
| **Review requested** | yes    | yes    | —      | A PR asks for your review                                       |
| **My CI failed**     | yes    | yes    | —      | One of your PRs goes red (again after each new push that fails) |
| **Mentioned**        | yes    | yes    | —      | You're @-mentioned in an issue or PR, or one of its comments    |

¹ For Linear: opened in a team you're on. Linear is watched only while it is
connected in [Settings → Integrations](./integrations.md); GitHub through the
`gh` CLI and GitLab through `glab`, as for every other signal.

**Labels** narrow it further: any of them, case-insensitive; leave it empty for
every item. Items in a repo outside the automation's projects are ignored.

The run is handed the event, not a backlog: the item, plus why it fired — the
failing checks with the tail of each failing log for _My CI failed_, the
comment for _Mentioned_. A "fix red CI" playbook starts from the broken line.

### Following

A signal trigger can also **follow** specific things — a Slack thread or
channel, a pull request, a Linear issue or project — and fire on what happens
there, whatever its projects and labels. Those filters only apply to events
from outside the list.

| Event                  | Source | Fires when                                                                  |
| ---------------------- | ------ | --------------------------------------------------------------------------- |
| **New reply**          | Slack  | A followed thread gets a reply                                              |
| **New message**        | Slack  | A followed channel gets a message                                           |
| **Mentions a feature** | Slack  | A message in a channel the bot is in contains a followed PR's feature terms |
| **New comment**        | GitHub | A followed PR gets a comment or review                                      |
| **New issue**          | Linear | An issue is opened in a followed Linear project                             |
| **New comment**        | Linear | A followed issue gets a comment                                             |

**Add** in the editor's **Following** section takes a pasted link, with the
reason "Added by you"; a teammate adds them itself when you send it one (see
[Teammates](./teammates.md#following-and-changing-itself)). Following something
turns its event on. Nothing that already happened there fires, and each follow
ends after 14 days unless extended (1 week, 2 weeks, 1 month or no end); an
ended one is kept, dimmed, for 30 days, and the next run's report mentions it.

**Catch up** looks back once. Following something new offers it: the follow
line in a teammate's or the Assistant's conversation carries a **Catch up**
button, and each row's menu in Following has it too. It starts one run of that
duty handed what already happened on the new items — a thread's replies, a
channel's messages since the followed pull request merged (or the last 30
days), a pull request's comments and reviews, a Linear project's open issues
and an issue's comments — and the feature terms are searched in Slack over the
same window when a Slack MCP server or the claude.ai Slack connector is
connected. Once it starts, the button
becomes a link to the run. Later runs only get what happens after it. It never
starts on its own, and a teammate starts one only when you ask.

A **pull request** brings feature terms — the names people would use for what
it ships, derived from its title, linked issues and changed areas — and follows
each Linear issue it names and the project that issue belongs to, listed under
it and ending with it.

Slack is read through Argus's own Slack bot, so only in channels it's in; a
followed channel it isn't in shows **Unreachable** until you invite it. With a
Slack MCP server or the claude.ai Slack connector connected for the run's
Claude account, a run also reads followed threads and channels and searches
the public and private channels your account can read for the feature terms
since the last run — never DMs or group DMs. Its read and search tools work at
_propose_; sending, scheduling and canvases don't. When a connector the run
needs (Slack or Linear it follows, a service its playbook names) isn't
connected for its account, the report says so rather than reporting nothing
new. That's the same split as the Linear source: native
when connected, MCP as the agent's fallback.

**A run Following fired stays inside Argus**: its report goes to the run
history and the teammate's conversation, fixes become proposals in the Inbox.
Whatever its autonomy, Argus holds it at _propose_ in code — it can't comment
on or review a PR, post or reply in Slack, create or comment on Linear issues,
or hand work to another teammate — and **Post report to Slack** is skipped for
it.

**Webhook** — runs the moment something calls it. Each automation gets its own
URL on your computer's gateway, `https://<your tunnel>/hooks/automations/<id>`,
reachable from outside through its [managed tunnel](./accounts.md) while remote access is on.
**Generate secret** in the editor shows the secret once; regenerate it any time,
which stops the old one working. A request has to prove it knows the secret:

- an `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the body>` header, which is
  what GitHub sends when you set the secret on a repository webhook, or
- `Authorization: Bearer <secret>`, for senders that can't sign (a CI step, a
  monitoring alert).

The JSON body becomes the run's event, so the playbook reads the payload
directly. A GitHub `ping` is answered without a run; a wrong secret and an
unknown automation get the same `401`.

Both event triggers keep the clock's rules:

- **Turning one on fires on nothing that already happened.** A signal trigger
  records what is true first; pausing forgets it, so turning it back on starts
  fresh.
- **Runs never overlap.** Events that arrive while a run is going wait for it.
- **Runs** — _one per event_ takes the waiting events one at a time; _one for
  everything new_ hands a single run all of them, so a burst coalesces. A
  signal trigger can also run _once a day at a set time_: events wait, and one
  run at that time (in the automation's timezone) gets all of them; with the
  host asleep then, it runs when it wakes.
- **At most, per hour** (1–60) caps the runs it starts; past it, events wait
  rather than being dropped. At most 50 wait per automation — past that, the
  oldest go.
- Autonomy, guardrails and the daily budget apply as to any run.

### Adding an event source

Everything that starts a run from an event goes through one function in the
host, `fireAutomationFromEvent(automationId, event)`
(`packages/host/src/services/automation/eventDispatch.ts`). An event is
`{ origin, kind, summary, items, payload, received_at }`; the dispatcher queues
it and applies the cap, the no-overlap rule and the fire mode, and the runner
applies the rest. An automation accepts events when its trigger carries `fire`
and `max_runs_per_hour`, so a new integration adds its trigger kind with those
two fields and calls the function — it never starts runs itself.

**Manual** — no clock at all. It only runs when you press **Run now**, which
every automation supports regardless of its trigger.

**Slack message** — runs when a message lands in a Slack channel: any
message, one that starts with a prefix (`deploy failed`), or one that
mentions a keyword (`rollback`), case-insensitive. Needs
[Slack connected](./integrations.md#slack), with the bot invited to the
channel. With several workspaces connected, the channel picker names each
channel's workspace. Only the members allowed to drive agents from that
workspace can fire it;
anyone else's message is ignored. Like the other event triggers, matches
queue, fire one run each or one for the batch, and stop at a per-hour cap. Set it up in Argus for Mac; the phones and the
web client show it but can't change the channel.

**No automation at all** — see [Quick runs](#quick-runs--one-off-without-saving).

### Only when there is work — the precheck

**Before each run** in the editor takes a shell command that decides whether a
run is worth starting at all. It runs right after the trigger fires, before any
agent starts or any signal is fetched, so a check that comes back empty costs
nothing:

- **Exit 0** — the run goes ahead as usual.
- **Any other exit** — the run is recorded as **skipped**, with the exit code
  and the last few lines of the command's output as the reason.
- **No answer within the timeout** (60 seconds unless you set another, up to
  30 minutes) — the command and whatever it started are stopped, and the run is
  skipped the same way.

It runs with `bash -c` in the first project in scope that is reachable, at the
repo root — a run has no worktree of its own, so there is nothing more specific
to run in. An automation with no projects in scope runs it in the run's own
directory. Use it for "only if `main` moved since yesterday", "only if there are
open issues labelled `triage`", or anything else a script can answer:

```sh
git fetch -q && [ "$(git rev-parse HEAD)" != "$(git rev-parse @{u})" ]
```

Skipped runs show in the run history on every client, with the reason, and
don't count toward the daily budget. Quick runs have no precheck.

### Continuing the previous run's conversation

By default every run starts from nothing: a fresh agent reads the playbook,
the signals and the automation's [memory](#memory). Turn on **Continue the
previous run's conversation** (under **Before each run**) and each run picks up
the last run's conversation instead — everything it read, decided and wrote —
and is told the history is the previous run's, so it works from current state.
Use it for a playbook that builds on itself day to day; memory stays the place
for what must survive long term.

Each run keeps its own directory and transcript, so the previous run's
conversation is copied into the new run rather than added to: deleting an old
run never breaks a newer one. A run that was skipped never had a conversation,
so the most recent run that did is the one continued.

When there is nothing to continue — the previous run's transcript was deleted
or swept, or the automation's runner can't carry a conversation over — the run
starts fresh, and its run page says so: _Started fresh: the previous run's
conversation was gone_. A run that did continue says _Continued the previous
run's conversation_.

---

## Which runner and model it uses

**Runner and model** in the automation editor picks what the run's agent talks
to. Leave it alone and the run follows the app-wide default
([App settings → Agents](./app-settings.md)); pin a runner and every run of that
automation uses it, whatever the default becomes later.

Model ids do not carry across runners — a gateway rejects another runner's ids —
so switching the runner clears the model back to that runner's default.

The pick carries through to the work: a session started from one of this
automation's proposals is created on the same runner, whether Argus auto-started
it or you pressed Start in the Inbox. The work was thought up by an agent on
that runner, so it continues there.

### Which Claude account it runs as

With more than one Claude account signed in, **Claude account** next to the
runner pins the automation to one of them. Leave it on **Default account** and
each run uses whichever account is active when it fires. Pin one when the
playbook needs something only that account has — MCP servers your work account
brings, say — and every run signs in as it, whatever the active account is.

A pinned run never moves to another account: if it hits that account's plan
limit it fails rather than retrying elsewhere, since the other accounts lack
what the pin was for. If the pinned account has been removed or needs you to
sign in again, the run fails straight away and says so; it does not quietly fall
back to another account. Sessions started from its proposals are pinned to the
same account.

The pin only applies on Claude Code. A custom runner brings its own
credentials, so the picker is hidden there and a pin is ignored. Quick runs
always follow the active account.

---

## Quick runs — one-off, without saving

Sometimes you just want a playbook run once. **Automations → Quick run**
(`/automations/quick`) is a box to type one into, a list of projects to point it
at, and a **Run once** button. Nothing is saved: no automation appears in the
list, and nothing is written to `automations.json`.

Everything else is identical to a scheduled run. It is the same neutral host
session, the same agent you can open and talk to, the same report,
and — this is the part that matters — the same
[autonomy ladder](#the-autonomy-ladder). A quick run has no autonomy of its own,
so it inherits the app default and is still floored by every project's ceiling.
It cannot ask for a higher rung, because there is no field in which to ask, and
it has no runner of its own either: it runs on the app default.
The MCP gate, the shell guard and the spend ceilings all see it as exactly what
it is.

**Run later** next to **Run once** takes a date and time instead. Something
has to remember a run that hasn't happened yet, so this one is saved: it
becomes an automation with a [once](#triggers) trigger, named after the quick
run, which appears in the list until it fires and then pauses itself. Delete
it from there, or edit its time, like any other.

Quick runs are kept in the same history as everything else — they live at
`/automations/quick`, open at `/automations/quick/runs/:runId`, and are swept
under one shared cap of fifty rather than one cap each.

### Save as an automation

A finished quick run has a **Save as automation** button. It creates a real
automation prefilled with the playbook and the projects you just used, so
nothing is retyped — which is what makes a one-off the way you write an
automation, rather than a dead end. It is saved **paused**, with a **manual**
trigger: a run you did by hand must not turn into a clock you never asked for.
Give it a schedule and enable it when you mean to.

The run itself stays a quick run. Its history is what actually happened.

---

## The autonomy ladder

How far a run may go on its own. Each rung strictly contains the one before it:

| Rung             | What it may do                                                        |
| ---------------- | --------------------------------------------------------------------- |
| **Propose**      | Write proposals into the Inbox. Touches nothing else — not one file.  |
| **Draft**        | Open a worktree, implement the change, commit — then stop.            |
| **Pull request** | Also push the branch and open a draft PR.                             |
| **Auto-merge**   | Also merge, once CI is green. Never a default; opt in per automation. |

### The model in one place

**Every action is decided by the repository it touches.** An automation (or a
teammate) has one level per project in scope: the lowest of the app default,
the teammate's level in that project, the automation's own and the project's
ceiling. Starting a session, spawning an agent, opening a PR, reviewing or
merging is checked against the level of the project it acts on, so a run that
spans a **Propose** repo and an **Auto-merge** repo still works at
**Auto-merge** in the second.

The run's own session and a teammate's conversation can reach every project in
scope from one shell, so **their own shell and file edits** run at the lowest
level across those projects. Their tools do not.

The same rules hold for every agent working for the automation: its run's
agent, a teammate conversation, and each agent inside a session the automation
started (or one those sessions started in turn).

| Action                                 | Needs        | Also checked                                                                                                                                                                                   |
| -------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read, report, propose                  | Propose      | —                                                                                                                                                                                              |
| Start a session or agent, edit, commit | Draft        | Proposals: confidence and concurrency guardrails                                                                                                                                               |
| Push (`git push` or `open_session_pr`) | Pull request | Only its own session branch, unless `push_to_existing_branches`; never a forced push over someone else's branch; `max_files_changed` and `path_denylist` against everything the branch changes |
| Merge (any tool)                       | Auto-merge   | Green CI when `require_clean_ci` is on                                                                                                                                                         |

Merging always goes through a tool that can check CI: `merge_pull_request` for
a pull request, `merge_session` / `attempt_merge` / `continue_merge` /
`complete_session` for an Argus session. `gh pr merge` in an automation's shell
is refused at every level.

The effective level is the **lowest** of the three that are set: the app-wide
default
([App settings → Agents → Autonomy](./app-settings.md#autonomy)), the
automation's own setting, and the project's ceiling
([Project settings → `automations`](./project-settings.md#automations--how-far-automations-may-go-here)).
A repository can always ask for less than the app allows, and never for more.

**The app default is No cap** — unset, so it does not hold an automation back.
When nothing is set anywhere the level is Propose, and Propose is also the floor
a project drops to when it lists an automation as disabled.

### The ladder is code, not instructions

This is the part worth trusting. The rungs are not a paragraph in the playbook
that the model could reinterpret — they are enforced in three places, all in
Node:

1. **The MCP layer.** A run that calls `create_session` or `spawn_agent` in a
   project where it is at `propose` is refused, told why, and pointed back at
   `emit_proposal`. A playbook that explicitly instructs the agent to start work
   anyway still produces a proposal that waits for you. Merging and opening PRs
   are checked here too, per project. A run that links projects into a
   cross-project session (`linked_projects`, `link_session_project`) is checked
   against each of them; their worktrees go in the automation worktree
   location and share the session's concurrency slot.
2. **The shell.** Every agent Argus starts on an automation's behalf — the run's
   own agent and each session it started — has its publishing commands checked
   on the permission request itself. Below `pr`, `git push` and `gh pr create`
   are denied outright, in any spelling, whatever the permission mode says. At
   `pr` and above, a `git push` is checked for where it lands and what the
   branch changes before it runs, and `gh pr merge` is always refused.
   A read-only run can't use `gh api` or `gh run download` either; it reads
   GitHub through the `github_get` (always a GET) and `search_github_artifact`
   (downloads, greps and deletes an artifact on the host) tools instead.
3. **The permission mode.** A `propose` run is started in plan mode, so the CLI
   refuses edits before Argus is even asked. MCP tools that only read are
   allowed — from claude.ai connectors, plugins and your own servers, by the
   server's read-only annotation, else a known list (Slack) or the tool's
   verb; anything that sends or edits is refused (see
   [App settings](app-settings.md#what-a-read-only-run-may-do)). Its own `emit_proposal` and
   `emit_report` are allowed through, so an unattended run never stops to ask
   for the one call it exists to make.

### Taking over a session

The ladder covers what a run does unattended. The moment you send a message
into one of its sessions — from the Mac, the phone or the web client — the
session is yours: its agents may push and open PRs as in any session you
started, and it no longer counts against the automation's concurrency. Messages
agents and automations send each other don't count; only the composer does.

---

## Guardrails

Per-automation limits, applied to every proposal before it may start work:

| Guardrail                   | Default | What it does                                                                                                                                                                                            |
| --------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `confidence_threshold`      | `0.8`   | A proposal the run is less sure about than this never auto-starts.                                                                                                                                      |
| `max_concurrent_sessions`   | `2`     | Sessions this automation may have in flight at once.                                                                                                                                                    |
| `max_files_changed`         | `25`    | A branch touching more files than this cannot be pushed.                                                                                                                                                |
| `max_cost_usd_per_run`      | `0`     | Ceiling on one run's spend. `0` is off, which is the default.                                                                                                                                           |
| `max_run_minutes`           | `20`    | Wall-clock ceiling on one run. Past it, the run is stopped.                                                                                                                                             |
| `path_denylist`             | empty   | Globs no automation-started branch may touch, e.g. `["infra/**"]`.                                                                                                                                      |
| `require_clean_ci`          | `true`  | Gates auto-merge: CI must be green.                                                                                                                                                                     |
| `push_to_existing_branches` | `false` | Lets its sessions push to a branch they did not create — to fix a contributor's pull request, say, or a branch a session was opened on. Never by force. Off, a session pushes only a branch it created. |
| `retry_other_accounts`      | `true`  | A run that hits a Claude usage limit reruns on your next signed-in account. Never applies to an automation [pinned to an account](#which-claude-account-it-runs-as).                                    |

All nine are edited per automation in **Automations → the automation →
Autonomy**, including the spend ceiling. It ships **off**: how much a run may cost is a
decision about your own money, so nothing is capped until you say so — for a
built-in template as much as for one you wrote. An automation created before it
was editable had a $5 ceiling imposed on it; that one is cleared for you on
upgrade, and a number you picked by hand is left alone.

The time limit exists because nobody is watching an automation: an agent stalled
on a prompt would otherwise hold its schedule forever. Twenty minutes suits most
playbooks, but a triage run that reads a whole nightly CI run end to end needs
more — raise it on that automation rather than letting it fail every night.
Unlike the spend ceiling this one cannot be turned off; the minimum is a minute.

With more than one Claude account signed in, a run that hits a usage limit
reruns from the start on the next account — ones not already marked as limited
first — and only fails once they are all spent. Turn
`retry_other_accounts` off to stop that, or
[pin the automation to an account](#which-claude-account-it-runs-as) when it
must run as that one: a pinned run never moves, whatever this is set to.

Two more caps live above the individual automation, in
[App settings](./app-settings.md#autonomy): **concurrent automation sessions**
across all of them (default 3), and a **daily spend budget** in USD, also off
unless you set it.

Spend counts every runner. Claude Code and agents that report their own cost
count what they report; Codex and agents that report only tokens are priced at
API list rates, the same estimate the Usage screen shows.

A "session in flight" frees its slot when the session is **deleted**, not when
its agent goes idle — the branch is still open, unreviewed and unmerged, and
counting it as finished would let an automation stack up branches forever.

Project-level guardrails are additive: a repo's `path_denylist` is added to the
automation's, never substituted for it.

### What happens when a limit is hit

Nothing is killed mid-thought. A proposal that fails the gate lands as
**pending** in the Inbox with the reason attached, and you can start it by hand.
**Cost ceilings stop the next turn, not the current one** — a run that crosses
its ceiling finishes what it is saying, records what it spent, and is marked
failed with the reason; it does not lose its work. With the ceiling off, a run
is bounded by its own timeout and by the daily budget if you set one.

---

## Signal sources

What a run is handed before it starts thinking. Sources are per-automation, and
one that is not configured drops out of the run rather than failing it.

| Source                   | Mode   | Needs                          | Provides                                                                                                             |
| ------------------------ | ------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **GitHub**               | native | `gh` logged in                 | Issues assigned to you, PRs requesting your review.                                                                  |
| **GitHub pull requests** | native | `gh` logged in                 | Your open PRs, with CI state and comments since the last push.                                                       |
| **GitLab**               | native | `glab` logged in               | Issues assigned to you and merge requests requesting your review, on every GitLab instance an open project lives on. |
| **Linear**               | agent  | A Linear MCP server configured | Your assigned issues, fetched by the agent itself.                                                                   |

_Native_ sources are fetched by Argus and serialized into the run's prompt.
_Agent_ sources hand the agent instructions and let it do the fetching. With
`gh` logged out, a triage run reports an empty morning instead of failing.

---

## Proposals and the Inbox

A run asks for work by calling `emit_proposal`: a title, a summary, a rationale,
a self-reported confidence, the project it applies to, and what it thinks should
happen (`start_session`, `review`, `needs_info` or `ignore`).

It also writes the proposal's **call to action** — the button you see in the
inbox. Not everything a run finds is code to write, so the run says which of
these it is:

| `cta`                                                 | Button            | What pressing it does                                                          |
| ----------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| `{ kind: "start_session", label: "Start" }`           | **Start**         | Creates the worktree and starts a run                                          |
| `{ kind: "open_url", label: "…", url: "…" }`          | The run's wording | Opens the link in your browser                                                 |
| `{ kind: "delete_branch", branch: "…", force: true }` | The run's wording | Deletes that branch, after one more confirm                                    |
| `{ kind: "delete_session", session_id: "…" }`         | The run's wording | Retires that worktree, after one more confirm                                  |
| `{ kind: "delete_paths", paths: ["~/…"] }`            | The run's wording | Deletes those files and folders, after a confirm that lists each with its size |
| `{ kind: "copy_command", command: "…" }`              | The run's wording | Copies the command for you to paste into a terminal; Argus never runs it       |
| omitted                                               | none              | Only **Mark as done** or **Dismiss**                                           |

The `delete_` kinds are how a run asks for cleanup without ever doing it: a
run cannot delete a branch, a worktree or a file through them at any autonomy
level, so all it can do is make the case and hand you the button. Pressing one asks again — naming the
exact `git branch -d`/`-D`, or saying that the worktree and anything uncommitted
in it go — and only then does Argus do it. `delete_session` never takes the
branch with it; a branch worth deleting is its own proposal with its own
evidence.

`copy_command` is for a fix only you should carry out, when none of the kinds
Argus runs fits: deleting a simulator, pruning a package store. The card shows
the command in a code block and the button copies it. The proposal stays in the
inbox until you mark it done.

`delete_paths` takes up to 50 absolute or `~/` paths. Pressing it opens a sheet
that lists every path with its size, measured by Argus right then rather than
taken from the run, and the total. Confirming deletes them for good rather than
moving them to the Trash: what a run should name here is rebuildable output,
and the Trash would keep the space in use until it is emptied. Argus checks
every path again when you confirm, in code rather than in any prompt, and
refuses the whole action, naming the path and the reason, if any path:

- is outside your home folder, or resolves (through symlinks) outside it, or is
  a symlink itself
- contains `..`, is your home folder itself or one of its top-level folders
- is under `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.kube`, `~/.claude`, `~/Desktop`,
  `~/Documents`, `~/Pictures`, `~/Library/Keychains`, `~/Library/Messages`,
  iCloud Drive (`~/Library/Mobile Documents`) or a Photos library
- is under `~/.argus`, except build output inside a worktree slot
  (`~/.argus/worktrees/<project>/<slot>/…`) and `~/.argus/automation-runs/…`
- is a `.env*` file, is inside a `.git` folder, or is a whole checkout or
  worktree (a `.git` at its root) — those go through `delete_session`
- holds anything modified in the last 24 hours
- would need `sudo`: something in it belongs to another user, or a folder in it
  is read-only

A path that is already gone is listed as such and skipped. Afterwards the
proposal is accepted and shows what was freed and any path that could not be
deleted; it counts towards the automation's acceptance rate like any other
accepted proposal.

### Work on an existing branch

When the work belongs on a branch that already exists — fixing CI or answering
a review on an open pull request — the run names it:
`{ kind: "start_session", label: "Fix CI", branch: "my-pr-branch" }`. A
proposal whose source is a pull request in the same repository needs no
`branch`: Argus looks up the PR's head branch itself (not for PRs from forks).
Starting it then:

- **hands it to the session that already has the branch checked out** — the
  brief goes to its agent, queued behind whatever it is doing, or to a new
  agent there when none is running. An auto-started proposal does not make
  that session the automation's: it stays yours, outside the automation's
  ladder, its concurrency cap and its cleanup;
- otherwise **opens a new session on that branch**, fetching it from the
  remote when it only exists there. The automation did not create that
  branch, so it is not the session's own: without `push_to_existing_branches`
  its agent commits there and leaves the push to you, and with it the agent
  may only add commits on top — a forced push or a delete is always refused;
- and only when there is no such branch (or it is the default or a protected
  branch) creates a new one, as for any other proposal.

A proposal that names no `cta` falls back to **Start** when it recommends
`start_session` and has a project, to opening its source item when it has one,
and to no button at all otherwise. A proposal whose action is not
`start_session` cannot be started — the session it would create would have
nothing to do.

Argus decides what happens next, synchronously, and the answer comes back in the
tool result so the run can report what actually happened:

- **Auto-started** — the rung allows it, confidence clears the threshold, a
  session slot is free and the budget holds. Argus creates the worktree session
  and prompts an agent with the proposal.
- **Pending** — anything else. It waits in `/inbox` with the reason. You press
  its button — **Start** and get the same session you would have got, or
  whatever the run asked you to open — or **Dismiss**, and the reason is kept.

### Already done

Every pending proposal also carries **Mark as done**, for the case where you
did what it asked outside Argus: deleted the branch yourself, answered the
question, closed the issue. It takes the proposal out of the inbox the way a
dismissal does, but it is the opposite signal — the proposal was right — so it
counts towards the automation's acceptance rate rather than against it, and the
note you leave ("what did you do?") is never filed as a dismissal reason. On a
proposal with no button of its own it is the primary action, because dismissing
something you agreed with is the wrong answer to the wrong question.

### Yes, but

Most proposals are neither right nor wrong — they are close. **Add a note** on
any pending proposal opens one field with two ways to spend it:

- **Start with this note** — the work begins as it would have, and the note ends
  the agent's brief, named as yours. Where the note and the proposal disagree,
  the agent is told the note wins.
- **Ask for a better one** — nothing starts. The proposal stays in the inbox
  with your note attached, and the automation is run again so it can supersede
  it with a version that takes the note into account (or withdraw it, if your
  note convinced it there was nothing there). If a run is already going or the
  day's budget is spent, the note simply waits for the next scheduled run.

Both are kept. Notes you added on the way in are quoted back to the automation
in its calibration block, because a proposal that always needs the same
correction is a proposal that should have said so itself.

The Inbox groups by what you would do about it, not by which automation produced
it: proposals to decide on, reports nobody has read yet, work that was started
and is waiting for review, runs that failed, and what a run cleared for you.
**Filter** in its toolbar narrows it to one automation, one project, or both
(`/inbox?automation=<id>&project=<name>`); a project filter leaves out runs,
which belong to no project.

A finished run that wrote a report shows up under **New reports** — open it to
read it, or **Mark read** to clear it. The dot on the Inbox in the sidebar is
that list; a newer report from the same automation retires the older one, so a
report you never opened stops asking once it is out of date.

### The same thing, proposed twice

An inbox you did not empty used to fill up: yesterday's proposal was still
waiting, and today's run — which could not see it — proposed the same work
again. So every run is now handed **its own automation's undecided proposals**
before it thinks, and two tools to act on them:

| Tool                           | What it does                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `list_open_proposals`          | This automation's proposals still waiting on you, in full, with their ids and ages. |
| `emit_proposal` + `supersedes` | Emits the new one and takes the ones it replaces out of the inbox, pointing at it.  |
| `withdraw_proposal`            | Drops one on your behalf, with the evidence, when what it asked about is gone.      |

Withdrawal is for the case Argus cannot see by itself: you closed the PR, the
issue was resolved, someone did the work by hand. The run has to have checked
and say what it found — "PR #6478 was merged on Tuesday" — and that line is what
you see where the proposal was. A proposal that is merely old is still your
decision and is left alone.

Both are scoped to the automation that raised the proposal: a run can clear its
own, never another automation's, and never one you already decided on.

Nothing vanishes quietly. Cleared proposals are listed under **Argus cleared
these** in the Inbox for a day, and the proposal's own page keeps the reason for
good. They are counted separately from dismissals in the automation's track
record too, because a machine withdrawing its own proposal teaches nothing about
whether you wanted it — though a run that keeps proposing what a later run has
to replace is told so in its next prompt.

---

## Reports

A run's final assistant message is its report. Runs can do better than markdown
by calling `emit_report` with structured blocks — stats, tables, lists, session
references — which render as a dashboard rather than as prose. When both exist
the blocks win.

Reports are visible at `/automations/:automationId/runs/:runId`, along with the
run's status, cost, duration and a link to its host session. The proposals a
run raised sit in its report as the Inbox's own cards, so you can start,
dismiss or rework them right there; decided ones say what became of them. The home screen
carries a **Recent runs** list — the newest five, across every automation and
every quick run — because a run is the one thing in Argus that happens while
nobody is looking. A report you have not opened is flagged there and listed
first; opening it clears the flag, and so does a newer report from the same
automation, so only the latest one ever chases you.

With Slack connected, an automation can also post each finished report to a
Slack channel (**Post report to Slack** in its editor): the report as Slack
formatting, cut at a paragraph when it's long, with a link to the run in
Argus. A failed run posts why it failed.

Home also carries a **Needs you** section: the pending proposals and the runs
that failed, with the same Start and Dismiss buttons the Inbox has.

### Arguing with one

A report that calls something "not important enough for today" is a judgement,
and sometimes it is wrong. **Give feedback** on a finished run takes a note in
your own words and hands it back to that run's own agent — the same
conversation, picked up where it stopped, rather than a fresh firing that
re-reads every signal from scratch. It re-checks what it claimed, publishes a
corrected report over the old one, and the run goes back to `running` while it
does.

Feedback **adds**. The proposals already waiting in your inbox stay, whatever
the corrected report now says about them — a run answering feedback may emit
new proposals and nothing else. `withdraw_proposal` and `supersedes` are
refused at the tool for the length of that turn, not merely discouraged in the
prompt. Disagreeing about one item can never quietly empty the inbox of
everything else.

When you _do_ want something taken out, the dialog has a **Let it remove
proposals** switch. Turning it on is you saying so explicitly, and it lifts the
refusal for that one turn only. Every note you send is kept on the run, under
**Feedback**, with a badge when it was allowed to clear — a corrected report
that does not say what corrected it reads like the run simply changed its mind.

---

## Built-in templates

Ten ship with Argus, seeded on first launch and then editable like anything
else — the playbook is yours to rewrite.

**Every one of them ships disabled.** An automation that spawns an agent
unprompted has to be a deliberate choice, not something an update turns on, and
that holds even for the read-only ones.

| Template               | Default schedule  | Autonomy | What it does                                                                                                                      |
| ---------------------- | ----------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Standup digest**     | `09:00`, weekdays | Propose  | Summary of what landed, what is in flight and what stalled, plus a proposal per follow-up worth chasing.                          |
| **Morning triage**     | `07:30`, weekdays | Propose  | Finds tickets to pick up — assigned issues first, then the unclaimed backlog — topping your in-flight work back up to about four. |
| **Take the easy ones** | `08:00`, weekdays | Draft    | Implements the assigned issues it is confident about in their own worktrees, stops at the commit.                                 |
| **PR shepherd**        | every 30 minutes  | Draft    | Red CI on your PRs goes back to the session that wrote the branch; new review comments get a reply drafted.                       |
| **Regression sweep**   | `02:00`, nightly  | Draft    | Boots each project on a simulator, runs its run commands and a conductor smoke flow, reports failures with screenshots.           |
| **Branch janitor**     | `03:00`, nightly  | Propose  | Proposes cleanup for merged worktrees, summarises stalled sessions. Never deletes anything itself.                                |
| **Dependency watch**   | `09:00`, Mondays  | Propose  | What is behind, what actually changed in it, and which upgrades are worth a branch.                                               |
| **Fix my red CI**      | My CI failed      | Draft    | Reads the failing log, then hands the fix to the session that wrote the branch, or proposes one.                                  |
| **Review requested**   | Review requested  | Propose  | Drafts the review — verdict and comments with file and line — for you to read and post.                                           |
| **Triage new issues**  | New issue         | Propose  | Kind, duplicates, likely files and suggested labels for each new issue; a proposal for the small clear bugs.                      |

Schedules are seeded in your machine's timezone. Branch janitor and dependency
watch are pinned at Propose on purpose: deleting a worktree or a branch with
unpushed work in it is not undoable, and no major version bump is ever as easy
as it looks.

Branch janitor answers one question per branch — **is this work already in the
codebase?** — and proposes only when it can prove the answer. A merged ancestry
proves it; so does `git cherry` reporting the patch as equivalent, which is what
catches a rebase; so does a merged PR, which is the only evidence left after a
squash. A closed-unmerged PR or a won't-do ticket proves the opposite, which is
equally actionable. Anything it could not establish goes in the report rather
than the inbox, because a proposal you can only dismiss is the investigation it
failed to finish, handed to you.

What it proposes carries the deletion as its button: `delete_branch` for a loose
branch (with `force`, since a squashed or rebased branch is unmergeable by
ancestry even though it landed), `delete_session` for a worktree. It never
deletes anything itself.

---

## Describing one instead of writing it

**Automations → Describe it** takes a sentence — "every weekday at 8am, tell me
which of my open PRs have gone stale" — and hands back a draft: a name, a
playbook, a cron with a timezone, and the projects and signal sources it thinks
apply. You read it, edit anything, and press save.

Nothing is saved on your behalf, and three things about the draft are Argus's
call rather than the model's:

- **It arrives disabled**, the way every built-in template does. A model must
  not be able to create a live, scheduled, autonomous thing by itself.
- **It inherits the app-wide autonomy default.** A description asking for
  auto-merge does not get it — the suggested rung is dropped and the draft says
  so. Climb the ladder yourself, after you have read the playbook.
- **The schedule is checked before you see it.** The cron goes through the same
  evaluator the scheduler uses; one that does not parse — or parses but never
  fires — is repaired where it can be and otherwise downgraded to a manual
  trigger, with a note. The editor shows the next fire times either way.

A project the draft names that is not open, and a signal source that does not
exist, are dropped rather than saved.

### Rewriting a playbook you already have

An automation you have been running for a while usually needs editing, not
drafting. **Rewrite with Claude**, above the playbook in the automation's
configuration, takes an instruction — "before calling a branch unshipped, check
whether a merged PR already covers it" — and rewrites the playbook around it,
keeping the rest.

What comes back is shown next to what you have, and stays editable. Applying it
replaces the playbook in the editor; it reaches the host only when you press
save, so an automation is never rewritten underneath a run.

The same button is in the iOS app's automation editor, for devices granted
control. The rewrite runs on the computer either way — the phone only sends the
instruction and shows what came back.

### Adding to a playbook without editing it

**Extra instructions**, under the playbook, is for the rule you want on top of
what is already there — "skip anything labelled `needs-design`", "only look at
the mobile team's issues". Every run gets them straight after the playbook, and
where the two disagree the extra instructions win.

This is the way to bend a built-in. Once you edit a built-in's playbook it is
yours, and new releases stop improving it; extra instructions leave the
playbook stock, so it keeps taking those updates while your additions stay.

They change what a run is told, not what it is allowed: autonomy and guardrails
are enforced in Argus whatever the instructions say. A quick run has none — its
playbook is written for the one run anyway. The field is in the iOS app's
automation editor too.

---

## Memory

Every automation keeps a memory between runs, so it stops re-learning your
codebase every morning. It is laid out like Claude Code's own: a `MEMORY.md`
index with one line per memory, and one markdown file per memory with `name`,
`description` and `metadata.type` (`user`, `feedback`, `project` or
`reference`) frontmatter.

Each run is handed the index and the folder, opens the memories that bear on
it, and saves what took real exploration to find — where something is
implemented, how a project is laid out, a quirk of a source — with
`save_memory`. It can correct one by saving over it and drop one that turned
out wrong with `delete_memory`. Feedback on a run that states a lasting
preference is saved as a `feedback` memory. The tools work at every autonomy
rung, including propose, because they write nothing but the automation's own
memory.

**Memories**, under the automation's configuration, lists them: expand one to
read it, edit it, delete it, or add your own. The index is rebuilt from the
files on every change, so it can't drift.

---

## The calibration loop

Argus records how each proposal turned out — started and merged, started and
abandoned, dismissed and why, marked done by hand, superseded or withdrawn by a later run — and hands the next run of the same automation a
short block of its own track record. An automation whose high-confidence
proposals keep getting dismissed is told so, in its own prompt, before it ranks
anything.

This is what makes an automation not-a-cron: it gets told whether it was right.

---

## Where state lives

All of it under your Argus home (`~/.argus`, or `~/.argus-server` for the
[server app](./server-app.md) — the two never share):

| File                                      | Contents                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `automations.json`                        | The automations themselves.                                                                                      |
| `automation-runs.json`                    | Run history, with reports. A quick run's playbook and scope live here, on the run — never in `automations.json`. |
| `automation-runs/<automationId>/<runId>/` | One run's working directory.                                                                                     |
| `automation-memory/<automationId>/`       | The automation's memory: `MEMORY.md` plus one file per memory.                                                   |
| `automation-proposals.json`               | Proposals, across every automation.                                                                              |
| `automation-outcomes.json`                | The calibration record.                                                                                          |
| `automation-sessions.json`                | Which sessions an automation owns.                                                                               |

Deleting an automation cleans up its run directories and its memory. Run records survive a
restart; so does the schedule — `next_run_at` is persisted, which is what makes
catch-up possible at all.

---

## On a headless host

Automations are the main reason to run
[Argus Server](./server-app.md) on a Mac mini: a clock that only ticks when your
laptop is open is not much of a clock.

The scheduler starts with the app, before and independently of any window, and
touches no renderer — every state change goes out on the host bus. So a headless
server runs it unchanged, and the mini keeps triaging overnight.

When you pair a desktop to that host as **admin** and switch to it
([App settings → Hosts](./app-settings.md#hosts)), the automations you see are
the _host's_. Creating one, editing a playbook, pressing Run now, watching a run
progress live and starting a proposal from the Inbox all act on the machine that
runs the clock, and its live events stream back to you. There is nothing to
duplicate: your laptop is a window onto the mini's automations, not a second
copy of them.

Two things to know when the host is headless:

- **Its automations are its own.** A server has its own `ARGUS_HOME`, so it has
  its own automations, its own inbox and its own run history. Enabling something
  on your laptop does not enable it on the mini.
- **A huddle guest sees none of this.** Sharing an agent with someone hands them
  that agent and nothing else — the automation surface is not reachable from a
  scoped grant at all, and automation events are never forwarded to one.

---

## From your phone

[The iPhone app](../clients/apple/README.md) reaches the connected
computer's automations from the Automations button on its projects screen: the
automations themselves, the recent runs across all of them, and one run with
its report — structured blocks included. **Give feedback** on a finished run
works there too, switch and all.

The Inbox button next to it opens the decisions: every pending proposal, with
the run's own button to start the work, a Mark as done for what you already
handled, a Dismiss that takes a reason, and View run to jump to the run that
raised it — its report, and where to leave feedback. A
report you have not read yet is dotted in the run list, and opening it on the
phone clears it on the computer too — there is one inbox, not two.

A phone authors them too. Edit on an automation, and + on the automations
list, open the same fields the desktop editor has: name, description, trigger
(cron or a one-time date, timezone, catch-up), projects, signal sources, runner and model, autonomy, the
guardrails and the playbook itself. A signal trigger's **Following** list is
there too, with Add, Extend, Catch up and Stop following when the phone has control.
Saving is explicit, and deleting asks first; past runs and their reports
survive the automation. The automation's
**Memories** are listed on it too: tap one to read it, and with control, edit
or delete it.

**Quick run** — the other half of + — runs a playbook once with nothing saved
behind it, and drops you on the run as it goes. If it turns out to be worth
keeping, **Save as automation** on the finished run promotes it, paused and
without a schedule, into the editor.

- **Editing, Run now, Cancel, Start, Mark as done and Dismiss need the
  `control` grant.** Firing an automation or accepting a proposal starts an
  agent on the computer, and a playbook is code that runs unattended; a
  monitor-only device sees the lists and no buttons.
- **A huddle guest reaches none of it**, the same as everywhere else — every
  `automations.*` and `proposals.*` method is denied to a scoped grant.
- The lists poll rather than stream, like every other list on the phone.

---

## Teammates

An automation can belong to a [teammate](./teammates.md): a named agent that
owns several automations as its duties. A duty runs exactly like any other
automation, with two differences — it reads and writes its teammate's memory
instead of its own, and it never goes further than its teammate's autonomy.
Its runner, model, Claude account and guardrails left at their defaults follow
the teammate's at run time ([what a duty inherits](./teammates.md#what-a-duty-inherits)).
**Move to Teammate** on an automation's screen makes it one; its memories move
with it. Duties, and their runs, are listed on their teammate's page rather than
in the Automations list.

---

## Turning it all off

**App settings → Agents → Automations enabled** is the master switch for the
clock. With it off, nothing fires on a schedule and every automation can still
be run by hand. It is host state, so when you drive another Mac the switch
belongs to that machine.

Per project, the project's settings can name automations that must not act on that repo
at all, or cap the whole repo at a lower rung. See
[`automations` in Project settings](./project-settings.md#automations--how-far-automations-may-go-here).
