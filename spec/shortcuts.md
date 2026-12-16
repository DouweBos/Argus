# Keyboard shortcuts

Every command a key can run, on every platform, in one place: so a new shortcut never collides with an old one, a reserved key, or another platform's version of the same command.

**Level:** composite<br>
**Leads:** Mac

## Anatomy

Status: observed

A shortcut is a **command** with:

- an **id** that never changes (`app.command-palette`), shared by every platform and stored in a person's rebinds;
- a **scope**, where it is live: `global` (anywhere in the window), `session` (a session with a repository on screen), `code` (the session's code view), `gitPanel` (the git view or Diff tab), `editor` (the code view's editor while it has focus);
- a **default key** per platform, which may be none;
- whether it can be **rebound** in Settings → Keyboard.

The Mac's catalog is the source of truth. Its table below is written by the Mac app itself (`pnpm gen:shortcuts`), so it can't drift from the code.

### Mac catalog

<!-- prettier-ignore-start -->
<!-- mac-catalog:start -->
| Id | Command | Area | Scope | Mac | Rebindable |
| --- | --- | --- | --- | --- | --- |
| `app.new-session` | New Session | App | global | ⌘N | Yes |
| `app.delete-session` | Delete Session | App | global | ⌘⌫ | Yes |
| `app.add-project` | Add Project | App | global | ⌘O | Yes |
| `app.clone-repository` | Clone Repository | App | global | — | Yes |
| `app.new-project-from-blueprint` | New Project from Blueprint | App | global | — | Yes |
| `app.import-cli-projects` | Import Projects from Claude Code | App | global | — | Yes |
| `app.open-session` | Open Session | App | global | ⇧⌘O | Yes |
| `app.command-palette` | Command Palette | App | global | ⇧⌘P | Yes |
| `app.assistant` | Argus Assistant | App | global | ⌃⌘A | Yes |
| `app.settings` | Settings | App | global | ⌘, | No |
| `app.quit` | Quit Argus | App | global | ⌘Q | No |
| `go.back` | Back | Go | global | ⌘[ | Yes |
| `go.forward` | Forward | Go | global | ⌘] | Yes |
| `go.home` | App Home | Go | global | ⇧⌘H | Yes |
| `go.inbox` | Inbox | Go | global | ⇧⌘I | Yes |
| `go.automations` | Teammates | Go | global | — | Yes |
| `go.blueprints` | Blueprints | Go | global | — | Yes |
| `go.skills` | Skills | Go | global | — | Yes |
| `go.screen./agents` | Agents | Go | global | ⌥⌘1 | Yes |
| `go.screen./devices` | Devices | Go | global | ⌥⌘2 | Yes |
| `go.screen./runtimes` | Runtimes | Go | global | ⌥⌘3 | Yes |
| `go.screen./pull-requests` | Pull Requests | Go | global | ⌥⌘4 | Yes |
| `go.screen./notifications` | Notifications | Go | global | ⌥⌘5 | Yes |
| `view.panel.agents` | Agent View | Sessions and Panels | global | ⌘1 | Yes |
| `view.panel.code` | Code View | Sessions and Panels | global | ⌘2 | Yes |
| `view.panel.git` | Git View | Sessions and Panels | global | ⌘3 | Yes |
| `view.new-tab` | New Tab | Sessions and Panels | global | ⌥⌘T | Yes |
| `view.close-tab` | Close Tab | Sessions and Panels | global | ⌘W | No |
| `view.next-tab` | Show Next Tab | Sessions and Panels | global | ⌃⇥ | Yes |
| `view.previous-tab` | Show Previous Tab | Sessions and Panels | global | ⌃⇧⇥ | Yes |
| `view.side-panel` | Show or Hide Side Panel | Sessions and Panels | global | ⌘J | Yes |
| `view.terminal-tab` | Terminal Tab | Sessions and Panels | global | ⇧⌘T | Yes |
| `view.device-tab` | Device Tab | Sessions and Panels | global | ⌥⌘B | Yes |
| `agent.new` | New Agent | Agents | global | ⇧⌘A | Yes |
| `agent.new-tab` | New Agent in the Agent View | Agents | session | ⌘T | Yes |
| `agent.interrupt` | Interrupt Agent | Agents | global | ⌘. | Yes |
| `agent.focus-composer` | Focus Chat Input | Agents | global | ⌘L | Yes |
| `agent.next` | Show Next Agent | Agents | global | ⇧⌘] | Yes |
| `agent.previous` | Show Previous Agent | Agents | global | ⇧⌘[ | Yes |
| `agent.select.1` | Agent 1 | Agents | global | ⌃⌘1 | Yes |
| `agent.select.2` | Agent 2 | Agents | global | ⌃⌘2 | Yes |
| `agent.select.3` | Agent 3 | Agents | global | ⌃⌘3 | Yes |
| `agent.select.4` | Agent 4 | Agents | global | ⌃⌘4 | Yes |
| `agent.select.5` | Agent 5 | Agents | global | ⌃⌘5 | Yes |
| `agent.select.6` | Agent 6 | Agents | global | ⌃⌘6 | Yes |
| `agent.select.7` | Agent 7 | Agents | global | ⌃⌘7 | Yes |
| `agent.select.8` | Agent 8 | Agents | global | ⌃⌘8 | Yes |
| `agent.select.9` | Agent 9 | Agents | global | ⌃⌘9 | Yes |
| `git.fetch` | Fetch | Git | session | ⇧⌘F | Yes |
| `git.pull` | Pull | Git | gitPanel | ⇧⌘P | Yes |
| `git.push` | Push | Git | session | ⇧⌘U | Yes |
| `git.branch` | New Branch | Git | session | ⌘B | Yes |
| `git.merge` | Merge | Git | session | ⇧⌘M | Yes |
| `git.rebase` | Rebase | Git | session | ⇧⌘R | Yes |
| `git.createPullRequest` | Create Pull Request | Git | session | — | Yes |
| `git.commit` | Commit | Git | gitPanel | ⌘↩ | Yes |
| `git.stash` | Stash | Git | session | ⇧⌘S | Yes |
| `git.snapshot` | Save Snapshot | Git | gitPanel | ⌥⌘S | Yes |
| `git.undo` | Undo Git Action | Git | gitPanel | ⌥⌘Z | Yes |
| `code.save` | Save | Code View | code | ⌘S | Yes |
| `code.save-all` | Save All | Code View | code | ⌥⌘S | Yes |
| `code.find-in-files` | Find in Files | Code View | code | ⇧⌘F | Yes |
| `code.toggle-navigator` | Toggle Navigator | Code View | code | ⌘B | Yes |
| `code.toggle-problems` | Toggle Problems | Code View | code | ⇧⌘M | Yes |
| `code.show-files` | Show Files | Code View | code | ⇧⌘E | Yes |
| `code.show-changes` | Show Changes | Code View | code | ⌃⇧G | Yes |
| `code.toggle-terminal` | Toggle Terminal | Code View | code | ⌃\` | Yes |
| `code.go-to-file` | Go to File | Code View | code | ⌘P | Yes |
| `code.open-quickly` | Open Quickly | Code View | code | ⇧⌘O | Yes |
| `code.workspace-symbols` | Go to Symbol in Workspace | Code View | code | ⌘T | Yes |
| `code.next-editor` | Next Editor | Code View | code | ⌥⌘→ | Yes |
| `code.previous-editor` | Previous Editor | Code View | code | ⌥⌘← | Yes |
| `code.find-references` | Find References | Code View | code | ⇧F12 | Yes |
| `code.rename-symbol` | Rename Symbol | Code View | code | F2 | Yes |
| `code.format` | Format Document | Code View | code | ⌥⇧F | Yes |
| `code.word-wrap` | Word Wrap | Code View | code | ⌥Z | Yes |
| `code.send-selection` | Send Selection to Agent | Code View | code | ⌥⌘L | Yes |
| `editor.toggleLineComment` | Toggle Line Comment | Editor | editor | ⌘/ | Yes |
| `editor.toggleBlockComment` | Toggle Block Comment | Editor | editor | ⌥⇧A | Yes |
| `editor.moveLinesUp` | Move Line Up | Editor | editor | ⌥↑ | Yes |
| `editor.moveLinesDown` | Move Line Down | Editor | editor | ⌥↓ | Yes |
| `editor.copyLinesUp` | Copy Line Up | Editor | editor | ⌥⇧↑ | Yes |
| `editor.copyLinesDown` | Copy Line Down | Editor | editor | ⌥⇧↓ | Yes |
| `editor.deleteLines` | Delete Line | Editor | editor | ⇧⌘K | Yes |
| `editor.insertLineBelow` | Insert Line Below | Editor | editor | ⌘↩ | Yes |
| `editor.insertLineAbove` | Insert Line Above | Editor | editor | ⇧⌘↩ | Yes |
| `editor.indentLines` | Indent Line | Editor | editor | ⌘] | Yes |
| `editor.outdentLines` | Outdent Line | Editor | editor | ⌘[ | Yes |
| `editor.selectLine` | Select Line | Editor | editor | ⌘L | Yes |
| `editor.addNextOccurrence` | Add Next Occurrence | Editor | editor | ⌘D | Yes |
| `editor.selectAllOccurrences` | Select All Occurrences | Editor | editor | ⇧⌘L | Yes |
| `editor.addCursorAbove` | Add Cursor Above | Editor | editor | ⌥⌘↑ | Yes |
| `editor.addCursorBelow` | Add Cursor Below | Editor | editor | ⌥⌘↓ | Yes |
| `editor.jumpToBracket` | Go to Bracket | Editor | editor | ⇧⌘\\ | Yes |
| `editor.goToLine` | Go to Line | Editor | editor | ⌃G | Yes |
| `editor.nextProblem` | Next Problem | Editor | editor | F8 | Yes |
| `editor.previousProblem` | Previous Problem | Editor | editor | ⇧F8 | Yes |
| `editor.goToDefinition` | Go to Definition | Editor | editor | F12 | Yes |
| `editor.triggerCompletion` | Show Completions | Editor | editor | ⌃Space | Yes |
| `editor.fold` | Fold | Editor | editor | ⌥⌘[ | Yes |
| `editor.unfold` | Unfold | Editor | editor | ⌥⌘] | Yes |
| `editor.foldAll` | Fold All | Editor | editor | ⌘K ⌘0 | No |
| `editor.unfoldAll` | Unfold All | Editor | editor | ⌘K ⌘J | No |
<!-- mac-catalog:end -->
<!-- prettier-ignore-end -->

## States

Status: observed

### Translating a Mac key

Every other platform starts from the Mac's key, translated:

| Mac           | Windows/Linux and web              |
| ------------- | ---------------------------------- |
| ⌘             | Ctrl                               |
| ⌥             | Alt                                |
| ⇧             | Shift                              |
| ⌃ (without ⌘) | Ctrl                               |
| ⌃⌘ together   | Alt (Ctrl+Alt is already ⌥⌘'s)     |
| ↩ ⇥ ⌫ ⌦ ⎋     | Enter, Tab, Backspace, Delete, Esc |
| Arrows        | Up, Down, Left, Right              |

A key that translation makes collide, or that lands on a reserved key, gets its own key in Platform differences below.

### Platform keys

Generated by `pnpm gen:shortcuts` from the Mac catalog and Platform differences. "Windows/Linux" is the key the spec gives the command; "Windows/Linux app" and "Web" are what those clients bind today ("—" when they don't have it).

<!-- prettier-ignore-start -->
<!-- platform-keys:start -->
| Id | Mac | Windows/Linux | Windows/Linux app | Web |
| --- | --- | --- | --- | --- |
| `app.new-session` | ⌘N | Ctrl+N | Ctrl+N | — |
| `app.delete-session` | ⌘⌫ | Ctrl+Backspace | — | — |
| `app.add-project` | ⌘O | Ctrl+O | Ctrl+O | — |
| `app.open-session` | ⇧⌘O | Ctrl+Shift+O | — | — |
| `app.command-palette` | ⇧⌘P | Ctrl+Shift+P | Ctrl+K | — |
| `app.assistant` | ⌃⌘A | Alt+A | Alt+A | Alt+A |
| `app.settings` | ⌘, | Ctrl+, | Ctrl+, | — |
| `app.quit` | ⌘Q | Ctrl+Q | Ctrl+Q | — |
| `go.back` | ⌘[ | Ctrl+[ | Ctrl+[ | Ctrl+[ |
| `go.forward` | ⌘] | Ctrl+] | Ctrl+] | Ctrl+] |
| `go.home` | ⇧⌘H | Ctrl+Shift+H | Ctrl+1 | — |
| `go.inbox` | ⇧⌘I | Ctrl+Shift+I | Ctrl+2 | — |
| `go.automations` | — | — | Ctrl+4 | — |
| `go.screen./agents` | ⌥⌘1 | Ctrl+Alt+1 | Ctrl+3 | — |
| `go.screen./devices` | ⌥⌘2 | Ctrl+Alt+2 | — | — |
| `go.screen./runtimes` | ⌥⌘3 | Ctrl+Alt+3 | — | — |
| `go.screen./pull-requests` | ⌥⌘4 | Ctrl+Alt+4 | — | — |
| `go.screen./notifications` | ⌥⌘5 | Ctrl+Alt+5 | — | — |
| `view.panel.agents` | ⌘1 | Ctrl+1 | — | — |
| `view.panel.code` | ⌘2 | Ctrl+2 | — | — |
| `view.panel.git` | ⌘3 | Ctrl+3 | — | — |
| `view.new-tab` | ⌥⌘T | Ctrl+Alt+N | — | — |
| `view.close-tab` | ⌘W | Ctrl+W | — | — |
| `view.next-tab` | ⌃⇥ | Ctrl+Tab | — | — |
| `view.previous-tab` | ⌃⇧⇥ | Ctrl+Shift+Tab | — | — |
| `view.side-panel` | ⌘J | Ctrl+J | Ctrl+\\ | — |
| `view.terminal-tab` | ⇧⌘T | Ctrl+Shift+T | — | — |
| `view.device-tab` | ⌥⌘B | Ctrl+Alt+B | — | — |
| `agent.new` | ⇧⌘A | Ctrl+Shift+A | — | — |
| `agent.new-tab` | ⌘T | Ctrl+T | — | — |
| `agent.interrupt` | ⌘. | Ctrl+. | — | — |
| `agent.focus-composer` | ⌘L | Ctrl+L | — | Ctrl+K |
| `agent.next` | ⇧⌘] | Ctrl+Shift+] | — | — |
| `agent.previous` | ⇧⌘[ | Ctrl+Shift+[ | — | — |
| `agent.select.1` | ⌃⌘1 | Alt+1 | — | — |
| `agent.select.2` | ⌃⌘2 | Alt+2 | — | — |
| `agent.select.3` | ⌃⌘3 | Alt+3 | — | — |
| `agent.select.4` | ⌃⌘4 | Alt+4 | — | — |
| `agent.select.5` | ⌃⌘5 | Alt+5 | — | — |
| `agent.select.6` | ⌃⌘6 | Alt+6 | — | — |
| `agent.select.7` | ⌃⌘7 | Alt+7 | — | — |
| `agent.select.8` | ⌃⌘8 | Alt+8 | — | — |
| `agent.select.9` | ⌃⌘9 | Alt+9 | — | — |
| `git.fetch` | ⇧⌘F | Ctrl+Shift+F | — | — |
| `git.pull` | ⇧⌘P | Ctrl+Shift+P | — | — |
| `git.push` | ⇧⌘U | Ctrl+Shift+U | — | — |
| `git.branch` | ⌘B | Ctrl+B | — | — |
| `git.merge` | ⇧⌘M | Ctrl+Shift+M | — | — |
| `git.rebase` | ⇧⌘R | Ctrl+Shift+R | — | — |
| `git.commit` | ⌘↩ | Ctrl+Enter | — | — |
| `git.stash` | ⇧⌘S | Ctrl+Shift+S | — | — |
| `git.snapshot` | ⌥⌘S | Ctrl+Alt+S | — | — |
| `git.undo` | ⌥⌘Z | Ctrl+Alt+Z | — | — |
| `code.save` | ⌘S | Ctrl+S | — | — |
| `code.save-all` | ⌥⌘S | Ctrl+Alt+S | — | — |
| `code.find-in-files` | ⇧⌘F | Ctrl+Shift+F | — | Ctrl+Shift+F |
| `code.toggle-navigator` | ⌘B | Ctrl+B | — | — |
| `code.toggle-problems` | ⇧⌘M | Ctrl+Shift+M | — | — |
| `code.show-files` | ⇧⌘E | Ctrl+Shift+E | — | — |
| `code.show-changes` | ⌃⇧G | Ctrl+Shift+G | — | — |
| `code.toggle-terminal` | ⌃\` | Ctrl+\` | — | — |
| `code.go-to-file` | ⌘P | Ctrl+P | — | Ctrl+P |
| `code.open-quickly` | ⇧⌘O | Ctrl+Shift+O | — | — |
| `code.workspace-symbols` | ⌘T | Ctrl+T | — | — |
| `code.next-editor` | ⌥⌘→ | Ctrl+PageDown | — | — |
| `code.previous-editor` | ⌥⌘← | Ctrl+PageUp | — | — |
| `code.find-references` | ⇧F12 | Shift+F12 | — | — |
| `code.rename-symbol` | F2 | F2 | — | — |
| `code.format` | ⌥⇧F | Alt+Shift+F | — | — |
| `code.word-wrap` | ⌥Z | Alt+Z | — | — |
| `code.send-selection` | ⌥⌘L | Ctrl+Alt+L | — | — |
| `editor.toggleLineComment` | ⌘/ | Ctrl+/ | — | — |
| `editor.toggleBlockComment` | ⌥⇧A | Alt+Shift+A | — | — |
| `editor.moveLinesUp` | ⌥↑ | Alt+Up | — | — |
| `editor.moveLinesDown` | ⌥↓ | Alt+Down | — | — |
| `editor.copyLinesUp` | ⌥⇧↑ | Alt+Shift+Up | — | — |
| `editor.copyLinesDown` | ⌥⇧↓ | Alt+Shift+Down | — | — |
| `editor.deleteLines` | ⇧⌘K | Ctrl+Shift+K | — | — |
| `editor.insertLineBelow` | ⌘↩ | Ctrl+Enter | — | — |
| `editor.insertLineAbove` | ⇧⌘↩ | Ctrl+Shift+Enter | — | — |
| `editor.indentLines` | ⌘] | Ctrl+] | — | — |
| `editor.outdentLines` | ⌘[ | Ctrl+[ | — | — |
| `editor.selectLine` | ⌘L | Ctrl+L | — | — |
| `editor.addNextOccurrence` | ⌘D | Ctrl+D | — | — |
| `editor.selectAllOccurrences` | ⇧⌘L | Ctrl+Shift+L | — | — |
| `editor.addCursorAbove` | ⌥⌘↑ | Ctrl+Alt+Shift+Up | — | — |
| `editor.addCursorBelow` | ⌥⌘↓ | Ctrl+Alt+Shift+Down | — | — |
| `editor.jumpToBracket` | ⇧⌘\\ | Ctrl+Shift+\\ | — | — |
| `editor.goToLine` | ⌃G | Ctrl+G | — | — |
| `editor.nextProblem` | F8 | F8 | — | — |
| `editor.previousProblem` | ⇧F8 | Shift+F8 | — | — |
| `editor.goToDefinition` | F12 | F12 | — | — |
| `editor.triggerCompletion` | ⌃Space | Ctrl+SPACE | — | — |
| `editor.fold` | ⌥⌘[ | Ctrl+Alt+[ | — | — |
| `editor.unfold` | ⌥⌘] | Ctrl+Alt+] | — | — |
| `editor.foldAll` | ⌘K ⌘0 | Ctrl+K Ctrl+0 | — | — |
| `editor.unfoldAll` | ⌘K ⌘J | Ctrl+K Ctrl+J | — | — |
| `web.toggle-sidebar` | — | — | — | Ctrl+\\ |
| `web.shortcuts` | — | — | — | Ctrl+/ |
<!-- platform-keys:end -->
<!-- prettier-ignore-end -->

## Rules

Status: observed

- [Mac] Given the Mac catalog, when its default keys are compared, then no two commands share a key in the same scope. test `KeyboardShortcutsTests.swift#catalog`
- [Mac] Given a rebind onto another command's key, when Settings shows it, then it is a conflict until one of them is reset. test `KeyboardShortcutsTests.swift#conflict`
- [Mac] Given the catalog changes, when the tests run, then this spec's Mac catalog must match it. test `ShortcutSpecTests.swift#specMatchesCatalog`
- [Windows/Linux] [Web] Given a key a follower binds, when `pnpm lint` runs, then it must be the spec's key for that command, or a recorded drift row. no coverage: checked by `pnpm gen:shortcuts --check`, not a test
- [Windows/Linux] [Web] Given the spec's keys for a platform, when `pnpm lint` runs, then no two commands share a key in one scope and none is a reserved key. no coverage: checked by `pnpm gen:shortcuts --check`, not a test

## Interactions

Status: observed

- [Mac] Given Settings → Keyboard, when the user rebinds a command, then the new key survives a relaunch and Reset All forgets it. test `KeyboardShortcutsTests.swift#persistence`
- [Mac] Given a command with a key, when its menu item, button tooltip or palette row shows, then the key is shown as the catalog has it. no coverage: hints aren't tested

## Platform notes

Status: observed

### Platform differences

A follower's key differs from the translated Mac key only through a row here. **deliberate** is a decided difference; **drift** is a known difference still to fix (the check fails once the code changes, so the row gets removed); **only here** is a command only that platform has.

| Id                      | Platform      | Key                 | Kind       | Why                                                                                         |
| ----------------------- | ------------- | ------------------- | ---------- | ------------------------------------------------------------------------------------------- |
| `app.command-palette`   | Windows/Linux | Ctrl+K              | drift      | Predates the spec                                                                           |
| `go.home`               | Windows/Linux | Ctrl+1              | drift      | Predates the spec; Ctrl+1–3 are the session views' keys                                     |
| `go.inbox`              | Windows/Linux | Ctrl+2              | drift      | Predates the spec                                                                           |
| `go.screen./agents`     | Windows/Linux | Ctrl+3              | drift      | Predates the spec                                                                           |
| `go.automations`        | Windows/Linux | Ctrl+4              | drift      | Predates the spec; the Mac has no key for Teammates                                         |
| `view.side-panel`       | Windows/Linux | Ctrl+\              | drift      | Predates the spec                                                                           |
| `agent.focus-composer`  | Web           | Ctrl+K              | deliberate | Browsers keep Ctrl+L for the address bar                                                    |
| `view.new-tab`          | Windows/Linux | Ctrl+Alt+N          | deliberate | Ctrl+Alt+T opens a terminal on Ubuntu                                                       |
| `code.next-editor`      | Windows/Linux | Ctrl+PageDown       | deliberate | Ctrl+Alt+Right switches workspace on GNOME; Ctrl+PageDown is the usual editor-tab key there |
| `code.previous-editor`  | Windows/Linux | Ctrl+PageUp         | deliberate | Ctrl+Alt+Left switches workspace on GNOME                                                   |
| `editor.addCursorAbove` | Windows/Linux | Ctrl+Alt+Shift+Up   | deliberate | Ctrl+Alt+Up switches workspace on GNOME                                                     |
| `editor.addCursorBelow` | Windows/Linux | Ctrl+Alt+Shift+Down | deliberate | Ctrl+Alt+Down switches workspace on GNOME                                                   |
| `web.toggle-sidebar`    | Web           | Ctrl+\              | only here  | The web's sidebar can be hidden; the Mac's is the system's                                  |
| `web.shortcuts`         | Web           | Ctrl+/              | only here  | The web lists its keys in a cheatsheet; the Mac has Settings → Keyboard                     |

### Reserved keys

Keys a platform's system or browser keeps; the spec never gives them to a command there.

| Platform      | Key             | Why                            |
| ------------- | --------------- | ------------------------------ |
| Windows/Linux | Alt+F4          | Closes the window              |
| Windows/Linux | Alt+Tab         | Switches apps                  |
| Windows/Linux | Alt+Space       | Opens the window menu          |
| Windows/Linux | Ctrl+Esc        | Opens Start                    |
| Windows/Linux | Ctrl+Shift+Esc  | Opens Task Manager             |
| Windows/Linux | Ctrl+Alt+Delete | The secure attention key       |
| Windows/Linux | Ctrl+Alt+T      | Opens a terminal on Ubuntu     |
| Windows/Linux | Ctrl+Alt+Up     | Switches workspace on GNOME    |
| Windows/Linux | Ctrl+Alt+Down   | Switches workspace on GNOME    |
| Windows/Linux | Ctrl+Alt+Left   | Switches workspace on GNOME    |
| Windows/Linux | Ctrl+Alt+Right  | Switches workspace on GNOME    |
| Web           | Ctrl+N          | Browsers open a window         |
| Web           | Ctrl+T          | Browsers open a tab            |
| Web           | Ctrl+W          | Browsers close the tab         |
| Web           | Ctrl+Shift+N    | Browsers open a private window |
| Web           | Ctrl+Shift+T    | Browsers reopen a tab          |
| Web           | Ctrl+Tab        | Browsers switch tabs           |
| Web           | Ctrl+Shift+Tab  | Browsers switch tabs           |
| Web           | Ctrl+L          | Browsers focus the address bar |

## Conformance

Status: observed

| Platform      | Status         | Notes                                      |
| ------------- | -------------- | ------------------------------------------ |
| Mac           | Leads          |                                            |
| iPhone        | Not applicable | No hardware keyboard shortcuts             |
| iPad          | Missing        | No hardware keyboard shortcuts yet         |
| Windows/Linux | Drift          | See the drift rows in Platform differences |
| Android       | Not applicable | No hardware keyboard shortcuts             |
| Web           | Drift          | See the drift rows in Platform differences |

## Open questions

- Fix the Windows/Linux drift to the Mac's keys (palette Ctrl+Shift+P, Home Ctrl+Shift+H, Inbox Ctrl+Shift+I, Agents Ctrl+Alt+1, side panel Ctrl+J, no key for Teammates), or make some of today's keys deliberate (Ctrl+K for the palette is common on Windows)? Owner: @DouweBos
- The deliberate rows for reserved keys (New Tab Ctrl+Alt+N, editors Ctrl+PageUp/PageDown, add cursor Ctrl+Alt+Shift+Up/Down, the web's Ctrl+K) are proposals; confirm or change them. Owner: @DouweBos
- Delete Session translates to Ctrl+Backspace; would Ctrl+Delete read better on Windows and Linux? Owner: @DouweBos
- ⌃⌘ translates to Alt, so the assistant is Alt+A and agents are Alt+1–9; a menu bar that uses Alt mnemonics would compete for Alt+letter. Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusDesktop/App/Shortcuts/ShortcutCommand.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/Shortcuts.kt`
- Web: `clients/argus-web/src/ui/useKeyboardShortcuts.ts`
- Spec tables and checks: `scripts/gen-shortcuts.ts`, `clients/apple/ArgusDesktopTests/ShortcutSpecTests.swift`
