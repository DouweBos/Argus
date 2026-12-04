# Getting started

Argus is a desktop app for macOS (Apple Silicon) that runs Claude Code agents
in parallel — each in its own isolated git worktree, with an embedded Chromium
browser, live iOS simulator, Android emulator, and a full git client
side-by-side.

This page walks through the first five minutes: install, prerequisites, and
opening your first project.

---

## Install

Download the `.dmg` (or `.zip`) for Apple Silicon from the
[Argus website](https://argus.houwert.dev). Drag it to **Applications** and launch it.

Or install it with Homebrew:

```sh
brew install --cask douwebos/tap/argus
```

Updates install automatically.

---

## Prerequisites

Argus orchestrates other tools rather than reimplementing them, so a few
things should already be on your machine. Argus checks for them and shows a
card on the home screen for anything that's missing.

| Tool                       | Why                                                             |
| -------------------------- | --------------------------------------------------------------- |
| **`git`**                  | Sessions are isolated git worktrees, so git is required.        |
| **`claude` CLI**           | Argus runs Claude Code agents — install and sign in to the CLI. |
| **Xcode** (optional)       | Required if you want iOS simulators.                            |
| **Android SDK** (optional) | Required if you want Android emulators.                         |
| **Project tooling**        | Whatever your project already needs — Node, pnpm, Cocoapods, …  |

You don't need to authenticate Argus separately; it uses the same `claude`
CLI authentication that's already on your machine.

---

## First launch

The first time you open Argus you get a short welcome, a telemetry
choice and a project step, then the app itself. The project step lists the
repos you've already used the Claude Code CLI in — with how many chats each
has and when you last worked there — so you can tick the ones you want and
add them in one go, chats included. Nothing found, or want something else?
Choose a folder instead, or skip. From there:

1. **Fix anything flagged** — the home screen shows a card for each
   missing piece (`claude` CLI, Claude sign-in, git identity, simulator
   support, notifications) with a one-click fix.
2. **Pick a project** — point at a git repo on disk, or use **Import from
   Claude Code** to add more of the repos you've used the CLI in.
3. **Generate a project config** — Argus reads `package.json`, `Podfile`,
   `build.gradle`, and friends to infer how your project sets up. You can
   choose between **Quick generate** (fast, deterministic) and **Generate
   with Claude** (the `claude` CLI inspects your project and produces a
   tailored config). Either way, Argus shows the proposed config for review
   before saving it.

The config is stored by Argus on your Mac, so nothing is written to your
repo. A team that wants a shared baseline can export it and check it in as
`.argus.json`. See [Project settings](./project-settings.md) for
every field it can contain.

---

## Your first session

A **session** is the unit of work in Argus. One session = one isolated git
worktree + one Claude Code agent + the runtime views (simulators, browser,
terminals) attached to it.

To start one:

1. Open the project from the home screen.
2. Type a goal in plain English in the prompt box.
3. Leave the workspace on **New worktree** (or pick **Current checkout** to
   work in the project itself) and press Enter.

For a new worktree, Argus names the branch from your prompt, creates the
worktree under `~/.argus/worktrees/`, runs your
project's setup commands, allocates ports if your `.argus.json` declares a
`workspace_env`, boots simulators per-platform, and starts the agent. You
can fan out five sessions in parallel and they won't step on each other.

When a session is done, Argus helps you review the diff hunk-by-hunk,
commit, and merge or open a PR — without leaving the app.

---

## Where to go next

- [Concepts](./concepts.md) — sessions, worktrees, agents,
  and how Argus organises work.
- [Features](./features.md) — simulators, browser, terminals,
  run commands, git workflow, remote access, permissions.
- [Project settings](./project-settings.md) — every option in
  `.argus.json`.
- [App settings](./app-settings.md) — personal preferences.
- [Telemetry](./telemetry-events.md) — exactly what Argus sends home.
