# Argus Assistant

The assistant is an agent that knows Argus. Ask it in plain words and it
changes the setting, manages your automations, teammates and blueprints,
explains the
feature or takes you to the screen:

- "Switch to light theme"
- "Set my branch prefix in this project to `dbos/`"
- "Make the editor font 14"
- "Pause all my automations in this project"
- "Move my CI automations to a new teammate"
- "Is my Mac app blueprint still up to date with its reference?"
- "Where do I turn off finished notifications?"
- "Take me to keyboard shortcuts"

It has one ongoing chat, shared by every device, so you can start on the Mac
and carry on from your phone.

---

## Opening it

| Where                 | How                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mac**               | The prompt bar at the top of Home, **⌃⌘A** while Argus is in front (change it in Settings → Keyboard), or Help → Argus Assistant. It opens in a floating panel that stays above your windows. |
| **Windows and Linux** | The prompt bar at the top of Home, **Alt+A**, or Help → Argus Assistant. The chat opens full window at `/assistant`; Back returns to where you were.                                          |
| **iPhone**            | The prompt bar at the top of Home; the chat opens in a sheet.                                                                                                                                 |
| **Android**           | The prompt bar at the top of Home; the chat opens in a bottom sheet.                                                                                                                          |
| **Web**               | The prompt bar on Home or **Alt+A** opens the chat full window at `/assistant`; it's also the side panel's Assistant tab.                                                                     |

**New Chat** in the chat's menu leaves the conversation behind and starts a
fresh one.

---

## Changing settings

The assistant changes a setting as soon as you ask, then says what changed in
one line. Each change shows as a card listing every setting it touched, with
its old and new value, and an **Undo** button that puts them all back.

It can reach:

| Scope                      | What                                                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| App settings               | Everything in [App settings](./app-settings.md) that this computer stores.                                                                     |
| Project settings           | A project's [settings](./project-settings.md), stored on this computer.                                                                        |
| Per-project personal prefs | Branch prefix, pinned branches and the rest of a project's personal settings.                                                                  |
| Mac app preferences        | The Mac app's own preferences: editor font and size, tab width, menu-bar item and the like. Only when you're talking to it from Argus for Mac. |

It never reads or changes tokens, keys or other secrets. Undo works for the
changes made since Argus last started.

---

## Automations and teammates

The assistant reads and changes your [automations](./automations.md) and
teammates for you, through the same steps the app's own screens take:

| Ask it to                | What it does                                                                                                                                                                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List or explain          | Shows each automation's schedule, whether it's on, its projects, its teammate and how its last run went; reads recent runs.                                                                                                                                                 |
| Create or edit           | Creates an automation or a teammate, or changes its name, schedule, playbook, projects, autonomy, model or a teammate's soul.                                                                                                                                               |
| Turn on or off           | Switches an automation, or a teammate and its jobs with it.                                                                                                                                                                                                                 |
| Run now                  | Starts a run, like **Run Now**. A run can't be undone.                                                                                                                                                                                                                      |
| Follow                   | Follows a Slack thread or channel, a pull request, or a Linear issue or project on a job that reacts to events, extends when a follow ends, or stops following one. After a follow it asks whether to look for feedback so far and, on your yes, starts a **Catch up** run. |
| Memories                 | Lists, writes, rewrites and forgets what an automation or a teammate remembers between runs. A teammate's jobs share its memory.                                                                                                                                            |
| Hire from the gallery    | Creates a teammate from a gallery template, like Feedback Watcher, with its soul and jobs. It starts off.                                                                                                                                                                   |
| Teammate requests        | Lists the changes someone else asked a teammate to make to itself, and accepts or declines them for you as its owner.                                                                                                                                                       |
| Manage a teammate's jobs | Adds a new job, edits one, or takes one off the teammate so it runs on its own.                                                                                                                                                                                             |
| Move to a teammate       | Makes an automation a job of an existing teammate or of a new one named after it, its memories moving with it, like **Move to Teammate**.                                                                                                                                   |
| Delete                   | Deletes an automation, or a teammate with or without its jobs.                                                                                                                                                                                                              |

Every change shows as a card with what changed and an **Undo** button.
Undoing a delete brings back the same automation or teammate, with its run
history, memory, chats and jobs. Before it deletes or moves anything, the
assistant asks you in the chat and waits for your yes.

## Blueprints

The assistant reviews your [blueprints](./blueprints.md) and keeps them up to
date. Ask whether one is still current and it checks each reference project:
whether it still exists and how many commits it has had since the blueprint
last changed, then reads the files to see what moved on.

| Ask it to        | What it does                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Review           | Lists your blueprints, the projects made from each and how they went, and where the references drifted.    |
| Edit             | Changes a blueprint's name, summary, folder, references, scaffold, GitHub defaults, instructions or agent. |
| Bring up to date | Has Claude re-read the references and rewrite the instructions to what you say changed, then saves them.   |
| Generate         | Drafts a blueprint from existing projects, shows it to you, and saves it once you like it.                 |
| Delete           | Deletes a blueprint; projects made from it are kept.                                                       |
| Start a project  | Creates a project from a blueprint, like **New Project**.                                                  |

Every change has **Undo**, except starting a project. It asks for your yes
before deleting a blueprint or starting a project.

---

## Links in its replies

When the assistant mentions an agent, session, automation, run or teammate,
especially one it just made or started, it links to it. The link shows as a
small pill in the chat with an icon for what it is, and clicking it opens
that screen. The assistant doesn't move you to another screen on its own.

Every agent writes these: a markdown link to an `argus://` route (see
[Routing](./routing.md#deep-links) and
[References in chat](./features.md#references-in-chat)), like
`[Nightly disk sweep](argus://automations/<id>/runs/<runId>)`. The tools that
create, start or list a session, agent, automation, run, teammate, proposal or
issue return the `link` to paste.

---

## Finding things

The assistant reads Argus's docs before answering how-to questions, so its
answers match the version you're running. When you ask where something is,
or to be taken there, it opens the screen for you: on the device you're
asking from, never on another one.

It also has the rest of the Argus toolset, so "start a session in Argus to fix the
login bug" or "what are my agents doing?" work too.

---

## Model

The assistant runs on Claude Code. Pick its model in **Settings → LLM →
Assistant model**; blank lets Claude Code choose.
