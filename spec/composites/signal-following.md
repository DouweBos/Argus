# Following in signal triggers

A signal trigger can follow specific things: a Slack thread or channel, a pull request, a Linear issue or a Linear project. It fires on what happens there, not only on events across the automation's projects. A teammate keeps its own duties' follow lists up to date when you send it a link. It can also edit its own duties and soul when you ask, so you never open settings just because a feature shipped.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Reference cards](reference-cards.md)<br>
**Used by:** none yet

## Anatomy

Status: confirmed by @douwe in conversation 2026-12-15

- **New signal events**, next to the existing ones in the signal trigger editor:

  | Event                  | Source | Fires when                                                                  |
  | ---------------------- | ------ | --------------------------------------------------------------------------- |
  | **New reply**          | Slack  | A followed thread gets a reply                                              |
  | **New message**        | Slack  | A followed channel gets a message                                           |
  | **Mentions a feature** | Slack  | A message in a channel the bot is in contains a followed PR's feature terms |
  | **New comment**        | GitHub | A followed PR gets a comment or review                                      |
  | **New issue**          | Linear | An issue is opened in a followed Linear project                             |
  | **New comment**        | Linear | A followed issue gets a comment                                             |

- **Following**, a section of the signal trigger editor below Events. It has one row per followed item:
  - a leading source icon and the title (the thread's first line, `#channel`, the PR, issue or project title)
  - a subtitle: the reason (one line, e.g. "feedback on the new checkout flow"), the feature terms for a PR, and when the follow ends
  - items derived from another one (a PR's linked issues and their projects) indented under it, with "via #1234"
  - a trailing menu: Open, Extend, Stop following
  - **Add** pastes a link
- **Runs**, the existing choice, gains **Once a day at a set time**, next to One per event and One for everything new. Events wait, and a single run at that time gets all of them.
- **Self-change line** in the teammate's conversation. When it changes one of its duties or its soul, its reply carries a compact line ("Now following #checkout-feedback until 29 Dec") with **Undo**, like the Assistant's changes.
- **Feedback Watcher** in the teammate gallery: one duty with a signal trigger on the events above, running once a day at 09:00. It summarises feedback per feature in its report and turns what needs fixing into proposals in the Inbox.

## States

Status: confirmed by @douwe in conversation 2026-12-15

| Followed item | What shows                                                                               |
| ------------- | ---------------------------------------------------------------------------------------- |
| Active        | Row as above                                                                             |
| Ending soon   | Subtitle reads "ends tomorrow"; Extend is the first menu item                            |
| Ended         | Moves to an **Ended** group, dimmed; kept 30 days, then dropped                          |
| Unreachable   | Warning glyph and why: "Argus isn't in #channel", "PR not found", "Linear not connected" |

| Following section   | What shows                                                                     |
| ------------------- | ------------------------------------------------------------------------------ |
| Empty               | "Send @handle a Slack thread, a channel or a pull request to follow." with Add |
| Monitor-only device | List only, no Add or row menu                                                  |

## Rules

Status: confirmed by @douwe in conversation 2026-12-15

- [Mac] [iPhone] Given a followed item, when something happens there, then the signal fires for it whatever the automation's projects and labels are. Those filters apply only to events from outside the follow list. no coverage: to be added with the feature
- [Mac] [iPhone] Given an item added to Following, when the trigger next polls, then nothing that already happened there fires, like turning a signal trigger on. no coverage: to be added with the feature
- [Mac] [iPhone] Given a message from you naming a thread, channel, PR, issue or project and asking the teammate to watch it, when it answers, then the item is in Following on the duty it picked (its only signal duty, or the one it names in its reply). It gets a reason and an end date (default 14 days). no coverage: to be added with the feature
- [Mac] [iPhone] Given a PR to follow, when it is added, then the teammate stores feature terms derived from the PR (title, linked issue, user-facing names, changed areas). Each linked Linear issue is followed too, and so is the project each issue belongs to. These are listed under the PR and end with it. no coverage: to be added with the feature
- [Mac] [iPhone] Given a run with a followed PR's feature terms and a Slack MCP server configured, when it starts, then it is told to search Slack for those terms since the last run, across the public and private channels your account can read, never DMs or group DMs. Without one, only **Mentions a feature** from the bot's channels covers them. no coverage: to be added with the feature
- [Mac] [iPhone] Given a message to the teammate from anyone but you (another Slack member, someone else's Linear comment, another teammate, a duty), when it asks to change its follow lists, duties or soul, then the teammate changes nothing. It asks you in its newest conversation, with the change ready to accept. no coverage: to be added with the feature
- [Mac] [iPhone] Given your own message, when it asks for a change, then the teammate may follow and unfollow items, add or edit its own duties (playbook, trigger, extra instructions) and rewrite its soul. It never changes its autonomy, projects, guardrails, account, model or enabled switch. no coverage: to be added with the feature
- [Mac] [iPhone] Given any self-change, when it is made, then the conversation shows it with Undo, which restores exactly what was there before. no coverage: to be added with the feature
- [Mac] [iPhone] Given a duty the teammate added itself, when it is created, then it is paused if the teammate is paused and it inherits the teammate's autonomy like every duty. no coverage: to be added with the feature
- [Mac] [iPhone] Given a run fired by Following, when it acts on feedback, then everything it produces stays in Argus: a report in the teammate's conversation and proposals in the Inbox. It cannot comment on a PR, post or reply in Slack, or create or comment on Linear issues, whatever its autonomy, and **Post report to Slack** is off. no coverage: to be added with the feature
- [Mac] [iPhone] Given a followed item past its end date, when the day passes, then it moves to Ended, and the next run's report mentions it. no coverage: to be added with the feature

## Interactions

Status: confirmed by @douwe in conversation 2026-12-15

- [Mac] [iPhone] Given the Following section, when the user taps Add and pastes a link, then it is followed with the reason "Added by you". A PR gets feature terms and linked issues the same way as when sent to the teammate. no coverage: to be added with the feature
- [Mac] [iPhone] Given a followed row, when the user picks Open, then the Slack thread or channel, PR or issue opens in Argus where it can (the Slack thread pane, the PR detail), otherwise in the browser. no coverage: to be added with the feature
- [Mac] [iPhone] Given a followed row, when the user picks Extend, then it offers 1 week, 2 weeks, 1 month and No end. no coverage: to be added with the feature
- [Mac] [iPhone] Given a self-change line in the conversation, when the user taps Undo, then the change is reverted and the line reads "Undone". no coverage: to be added with the feature

## Platform notes

Status: confirmed by @douwe in conversation 2026-12-15

- **Slack reach:** Slack events are fetched natively through Argus's Slack bot, so only in channels it is a member of; a followed channel it isn't in shows Unreachable with "Invite @Argus to #channel". Searching your whole Slack for feature terms happens inside the run through the Slack MCP server, as your account. That's the same split as the Linear signal source: native when connected, MCP as the agent's fallback.

## Conformance

Status: confirmed by @douwe in conversation 2026-12-15

| Platform      | Status  | Notes         |
| ------------- | ------- | ------------- |
| Mac           | Missing | Not built yet |
| iPhone        | Missing | Not built yet |
| iPad          | Missing | Not built yet |
| Windows/Linux | Missing | Not built yet |
| Android       | Missing | Not built yet |
| Web           | Missing | Not built yet |

## Open questions

- None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Teammates/`
- iPhone/iPad: `clients/apple/ArgusRemote/`
- Windows/Linux: `clients/android/desktop/`
- Android: `clients/android/app/`
- Web: `clients/argus-web/`
