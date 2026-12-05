<div align="center">

<img src="build/icon.png" alt="Argus" width="128" height="128" />

# Argus

### The open-source IDE for parallel coding agents

Argus runs Claude Code, Codex and other agent CLIs side by side, each in its own git worktree with its
own terminals, browser, iOS simulator or Android emulator. Steer the agents and tap through their
devices from the iPhone, Android or web app. **Free and MIT licensed**, on your own subscription.

<a href="https://argus.houwert.dev/updates/Argus-latest-arm64.dmg"><img alt="Download for macOS" src="https://img.shields.io/badge/Download-macOS%20·%20Apple%20Silicon-d97757?style=for-the-badge&logo=apple&logoColor=white" /></a>
<a href="https://argus.houwert.dev"><img alt="Website" src="https://img.shields.io/badge/argus.houwert.dev-website-4c6ef5?style=for-the-badge" /></a>
<a href="https://argus.houwert.dev/docs/"><img alt="Docs" src="https://img.shields.io/badge/docs-read-1f2937?style=for-the-badge" /></a>

![macOS 15+ · Apple Silicon](https://img.shields.io/badge/macOS-15%2B%20Apple%20Silicon-black)
![iPhone · Android · Web](https://img.shields.io/badge/clients-iPhone%20·%20Android%20·%20Web-5fa04e)
![SwiftUI · Node host](https://img.shields.io/badge/SwiftUI-Node%20host-f05138)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/agent@dark.png" />
  <img alt="Argus for Mac: an agent's transcript with a grep, a read, an edit and a passing test run, next to the iPhone simulator it is testing on" src="shots/out/agent@light.png" />
</picture>

</div>

---

## What it does

|                                   |                                                                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One worktree per session**      | Every session is a git worktree off the branch you pick, with its own agent, terminals, dev server port and device. A checked-in `.argus.json` declares what a fresh worktree needs.                    |
| **Devices the agent can drive**   | Live iOS simulator and Android emulator mirroring and an embedded browser. The agent taps, types and scrolls through the app it just built, and you watch it happen.                                    |
| **Remote control**                | The iPhone, Android and web apps start and steer agents, answer their questions and approve tool prompts. Simulators and emulators stream live, and your taps and keystrokes go straight to the device. |
| **Huddles**                       | Share one agent and one device with a link. Guests message the agent and drive the shared simulator from a browser; the grant covers that session only and ends with the huddle.                        |
| **Review and stage by hunk**      | A full git client per session: unified or split diffs, hunk-level staging, branches, stashes and commits. Merge the worktree back or open a pull request.                                               |
| **Your agent, your subscription** | Claude Code, Codex, Cursor, Gemini CLI, OpenCode and any ACP agent, signed in with your own plan or API key. Argus doesn't resell tokens, and running agents on your Mac needs no Argus account.        |
| **End-to-end encrypted**          | Clients reach your Mac over the local network, Tailscale or a managed Cloudflare tunnel. Every connection is a Noise channel between client and host, so a tunnel only carries ciphertext.              |
| **Scriptable**                    | The `argus` command starts, messages and waits on agents from a shell; agents get the same tools over MCP to spawn and review their own sub-agents.                                                     |

Also: automations that start work on a schedule or a signal, teammates, blueprints, a permission
broker, organisations for multi-repo products and a headless server build. The full list is in the
[docs](https://argus.houwert.dev/docs/features).

---

## Watch the agent work

Every agent streams into its own tab: its reasoning, each file it reads, the diff it makes and the
command it runs, as they happen. Answer a question, approve a tool call or ask a side question
without stopping the run.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/agent-detail@dark.png" />
  <img alt="An agent's transcript: the prompt, a grep, a read, an inline diff, passing tests and the app running offline on the simulator beside it" src="shots/out/agent-detail@light.png" />
</picture>

## Several agents at once

Each session is its own worktree with its own agent, terminals, port and device, so five tasks run
side by side without stashing or colliding.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/flock-poster@dark.png" />
  <img alt="The Agents list in Argus: five agents on five branches, three running, one idle and one waiting for input" src="shots/out/flock-poster@light.png" />
</picture>

## Review the diff

Changed files, unified or split diffs, hunk-level staging, commits, stashes and conflicts, all in
the session. Keep the branch that works and delete the rest.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/review-detail@dark.png" />
  <img alt="The git panel: file list, unified diff, hunk-level staging" src="shots/out/review-detail@light.png" />
</picture>

## Agents and devices from your phone or a browser

The host runs on your Mac; the [iPhone, Android and web apps](https://argus.houwert.dev/#clients)
connect to it. Give one the Control grant and it can start agents, message them and interrupt them,
and open a simulator or emulator to tap through it live. Or run the host headless on a Mac mini.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/remote-poster@dark.png" />
  <img alt="Argus's Remote settings: local network, Tailscale and Cloudflare addresses, background push and paired devices with their permissions" src="shots/out/remote-poster@light.png" />
</picture>

## Huddles

Start a huddle on a session and send the link. Guests open it in a browser and, once you let them
in, read the conversation, message the agent, answer its tool prompts and drive the shared simulator
alongside you. Their access ends with the huddle.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/huddle-poster@dark.png" />
  <img alt="A huddle: a teammate asks to join one agent's run from a browser, with Allow and Deny" src="shots/out/huddle-poster@light.png" />
</picture>

## Automations

Automations run on a schedule or a signal, read your issues, pull requests and crash reports, and
leave proposals in an inbox, each with a confidence, a rationale and its source. An autonomy ladder
decides how far a run may go on its own: propose, draft, open a PR, or merge when CI is green.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="shots/out/automations-poster@dark.png" />
  <img alt="The automations inbox: proposals with confidence, rationale and source" src="shots/out/automations-poster@light.png" />
</picture>

---

## Download

**[Download Argus for macOS](https://argus.houwert.dev/updates/Argus-latest-arm64.dmg)** (Apple
Silicon, macOS 15+), or install it with Homebrew:

```sh
brew install --cask douwebos/tap/argus
```

It updates itself. Bring your own agent CLI, such as
[Claude Code](https://docs.anthropic.com/en/docs/claude-code), with your own subscription or API key.
Then read [Getting started](https://argus.houwert.dev/docs/getting-started), or open
[argus.houwert.dev](https://argus.houwert.dev) for the web app.

## Build from source

<details open>
<summary><b>Prerequisites</b></summary>

- macOS 15+ (Apple Silicon)
- [mise](https://mise.jdx.dev/) — pins Node 24 and pnpm 12 (see `mise.toml`)
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) on your `PATH`, with your own
  subscription or API key
- Xcode + iOS Simulators for the iOS features; Android SDK + an AVD for Android (optional)

</details>

```sh
mise install        # node, pnpm
pnpm install        # dependencies + conductor + scrcpy-server bootstrap
pnpm build:bridge   # native iOS capture bridge (required for simulator mirroring)
```

### Run

Argus for Mac is the desktop app: open `clients/apple/ArgusRemote.xcodeproj` and run the
`ArgusDesktop` scheme, or build it from the command line. A Debug build ("Argus Dev") keeps its
state in `~/.argus-mac-dev`, apart from an installed Argus.

```sh
xcodebuild -project clients/apple/ArgusRemote.xcodeproj -scheme ArgusDesktop \
  -destination 'platform=macOS' build
pnpm dev:host       # the host core on its own, as a plain Node process
pnpm lint           # tsc + eslint + prettier + CSS-module and cycle checks
pnpm test           # vitest
pnpm storybook      # Peacock design system at :6006
pnpm shots          # regenerate the product screenshots (see below)
```

The project is signed with the maintainer's Apple team. To build with your own team, or ad-hoc
signed with no team at all, see [Building Argus for Mac](CONTRIBUTING.md#building-argus-for-mac-without-the-maintainers-apple-team).
The simulator bridge relies on Apple's private CoreSimulator and SimulatorKit frameworks, so a new
Xcode release can break it.

Argus for Mac replaced the Electron app in v0.72.0; the Electron app has since been removed from
the repo, and existing Electron installs update into Argus for Mac.

---

## Configure a project: `.argus.json`

Drop this in any repo root to make it Argus-ready:

```json
{
  "setup": {
    "copy": ["node_modules", "Pods"],
    "symlink": [".env", ".env.local"],
    "commands": ["pnpm install --frozen-lockfile"]
  },
  "terminals": [{ "name": "Shell", "dir": "." }],
  "workspace_env": {
    "name": "PORT",
    "base_value": 3000,
    "range": 100,
    "strategy": "sequential"
  },
  "run": "pnpm start"
}
```

| Field            | Purpose                                                                        |
| ---------------- | ------------------------------------------------------------------------------ |
| `setup.copy`     | Dirs/files copied into each new worktree (globs; `{ path, exclude }` to prune) |
| `setup.symlink`  | Files symlinked from the main repo (globs; same object form as `copy`)         |
| `setup.commands` | Shell commands run after copy/symlink                                          |
| `terminals`      | Tabs auto-opened per session (name + working dir)                              |
| `workspace_env`  | Env var set per-session with a unique port/offset                              |
| `run`            | Command executed by the Run button                                             |

`.argus.local.json` (gitignored) overrides or extends the base config. Everything here is also
editable in-app under Project Settings; the full reference is in
[`docs/project-settings.md`](docs/project-settings.md).

---

## Architecture

A pnpm monorepo of the host core, its clients and the design system, behind a three-panel desktop app: workspace sidebar on the left, agent control in
the center, runtime and testing on the right.

| Package             | What it is                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `packages/host`     | `@argus/host` — sessions, agents, git, terminals, simulators, command registry. **Plain Node** |
| `packages/peacock`  | `@argus/peacock` — the design system: tokens, icons, components                                |
| `clients/apple`     | Argus for Mac and the iPhone client, in SwiftUI                                                |
| `clients/android`   | The Android client and Argus for Windows/Linux (`:desktop`), in Kotlin and Compose             |
| `clients/argus-web` | The web client                                                                                 |
| `native/`           | Swift/ObjC simulator bridge                                                                    |

The interesting constraint is that **`packages/host` is plain Node** — it never imports a desktop
shell (`packages/host/src/noElectron.test.ts` and a `no-restricted-imports` rule keep it that way).
Anything the desktop shell alone can do (open a browser, reach the keychain, post a notification) goes through the
`HostPlatform` seam in `packages/host/src/platform.ts`, which has a headless Node implementation
where every capability degrades to a documented no-op. A Linux box or a bare CLI can run the core.

Host services live one directory per domain under `packages/host/src/services/`: `session/`
(worktrees, setup, merge), `agent/` (the Claude Code subprocess and its stream-json), `terminal/`
(node-pty), `simulator/` (simctl plus the native bridge), `command/` (the registry), `remote/` (the
Noise/WS gateway), and about twenty more.

`CLAUDE.md` has the full map, the conventions, and the rules that matter when adding to any of it.

### Session lifecycle

1. **Create** — `git worktree add` from the base branch.
2. **Setup** — the `.argus.json` pipeline runs: copy, symlink, commands.
3. **Work** — the agent works in the worktree; terminals, simulator, and browser attach automatically.
4. **Review** — inspect the diff, stage hunks, commit, optionally stash.
5. **Merge** — one-click merge back into the base branch.
6. **Delete** — kills the agent and terminals, and resets the worktree folder for the next session.

Worktrees live in reusable folders at `~/.argus/worktrees/{RepoName}-argus-worktrees/slot-NN/`, outside
your project directory, so your primary checkout and your git client stay clean, and build caches keyed
by the folder's path stay warm from one session to the next.

<details>
<summary><b>Key technical decisions</b></summary>

<br />

| Decision                                   | Why                                                               |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `node-pty` for terminals                   | Same as VS Code — fast spawn, reliable PTY                        |
| Git CLI over libgit2                       | libgit2's worktree support is incomplete                          |
| Claude Code as a `stream-json` subprocess  | Structured events over piped stdio, not a fragile interactive PTY |
| Native binary for the iOS simulator bridge | Private CoreSimulator frameworks are unreachable from Node.js     |
| Worktrees outside the project directory    | Keeps the user's repo and git client clean                        |
| `packages/host` as plain Node              | The core runs headless — a Linux box or a CLI can host it         |
| Noise IK for the remote gateway            | The tunnel only ever sees ciphertext; keys are pinned per device  |
| MCP server baked in                        | Any MCP-aware agent can drive Argus sessions out of the box       |

</details>

<details>
<summary><b>Screenshots are generated, not taken</b></summary>

<br />

`pnpm shots` builds Argus for Mac (Debug) and attaches it, as a second window, to a small fixture
host: a stand-in for the host core that answers the app's socket from canned data. No real
sessions, no Claude auth, no simulator — so the output is identical run to run and safe to publish.
The app captures nothing itself; the runner shoots its window through WindowServer, so whoever runs
it needs Screen Recording permission.

Scenarios with a `beats` list are **recorded**: the runner pushes one beat's events at a time,
screenshots between steps, and stitches the frames with ffmpeg — a scripted sequence is
reproducible in a way a screen recording never is.

Scenarios are plain data in `scripts/shots/fixture/scenarios/`; `scripts/shots/` turns them into what the
Mac app asks for, with real git repos behind the worktrees for the Git view. To add a shot, add a
scenario (and, if the Mac needs it, an entry in `scripts/shots/scenes.ts`) and run `pnpm shots`.
`pnpm shots --check` compares against the committed images, so a UI change that breaks the README or
the website fails the build instead of rotting quietly. `--no-build` reuses the last build and
`--only <id>` runs one scenario.

</details>

---

## Contributing

Argus is small, opinionated, and moving fast, which makes it a good time to join. Agent orchestration,
the simulator pipeline, a new MCP primitive, an icon in Peacock, a thoughtful bug report: all of it
counts.

Start with [CONTRIBUTING.md](CONTRIBUTING.md) for setup, conventions and how PRs land; `CLAUDE.md`
is the full map of the codebase. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
Found a security issue? Report it privately, as described in [SECURITY.md](SECURITY.md).

## Telemetry and privacy

Argus asks on first launch how much it may send. The floor is one anonymous heartbeat per launch
(a random install id and the app version); opting in to full telemetry adds feature-usage events and
scrubbed errors. Prompts, code, agent output, names, paths and URLs are never sent. Every event and
property is listed in [`docs/telemetry-events.md`](docs/telemetry-events.md).

Builds from source send nothing at all: the analytics key is only injected into official releases.

## License

[MIT](LICENSE) © Douwe Bos. Vendored third-party code keeps its own license, next to the code.

---

<div align="center">

> _In the myth, Argus Panoptes had a hundred eyes — some always open, some always watching. When he
> was slain, the goddess Hera set his eyes into the tail of the peacock, where they glitter to this
> day._
>
> _This repo is those eyes. The [`@argus/peacock`](./packages/peacock) design system is where they
> live._

</div>
