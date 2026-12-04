# Argus Assistant

The assistant is an agent that knows Argus. Ask it in plain words and it
changes the setting, explains the feature or takes you to the screen:

- "Switch to light theme"
- "Set my branch prefix in this project to `dbos/`"
- "Make the editor font 14"
- "Where do I turn off finished notifications?"
- "Take me to keyboard shortcuts"

It has one ongoing chat, shared by every device, so you can start on the Mac
and carry on from your phone.

---

## Opening it

| Where       | How                                                                                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mac**     | The prompt bar at the top of Home, **⌃⌘A** while Argus is in front (change it in Settings → Keyboard), or Help → Argus Assistant. It opens in a floating panel that stays above your windows. |
| **iPhone**  | The prompt bar at the top of Home; the chat opens in a sheet.                                                                                                                                 |
| **Android** | The prompt bar at the top of Home; the chat opens in a bottom sheet.                                                                                                                          |
| **Web**     | The prompt bar on Home opens the chat full window at `/assistant`; it's also the side panel's Assistant tab.                                                                                  |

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
| Project settings           | A project's [config](./project-settings.md), stored on this computer over the repo's `.argus.json`. Never edits the checked-in file.           |
| Per-project personal prefs | Branch prefix, pinned branches and the rest of a project's personal settings.                                                                  |
| Mac app preferences        | The Mac app's own preferences: editor font and size, tab width, menu-bar item and the like. Only when you're talking to it from Argus for Mac. |

It never reads or changes tokens, keys or other secrets. Undo works for the
changes made since Argus last started.

---

## Finding things

The assistant reads Argus's docs before answering how-to questions, so its
answers match the version you're running. When you ask where something is,
it opens the screen for you: on the device you're asking from, never on
another one.

It also has the full Argus toolset, so "start a session in Argus to fix the
login bug" or "what are my agents doing?" work too.

---

## Model

The assistant runs on Claude Code. Pick its model in **Settings → LLM →
Assistant model**; blank lets Claude Code choose.
