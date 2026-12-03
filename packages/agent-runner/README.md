# @argus/agent-runner

Runs a coding agent as a subprocess and turns its output into one event stream.

- **Contract** (`types.ts`): `LlmRunner` (preflight, spawn, one-shot,
  transcript fork, capabilities) and `LlmRunnerHandle` (send, interrupt,
  set model / permission mode / effort, events), `CanonicalPermissionMode`,
  `TurnStop`, `McpServers`. Every runner, built in or not, implements these.
- **Claude Code**: `new ClaudeCodeRunner({ settings })` spawns
  `claude --print --output-format stream-json --input-format stream-json` and
  returns a `ClaudeCodeHandle`. `settings()` is read on every spawn
  (`{ artifacts, partialMessages }`, both on by default). `runClaudePrint` is
  the one-shot `claude -p` helper (titles, commit messages). Also:
  `ControlHandler` (permission prompts, `PermissionRequestPayload`),
  `toClaudePermissionMode`, transcript helpers (`claudeProjectSlug`,
  `findClaudeTranscript`, `truncateClaudeJsonl`), allow-rule matching.
- **Processes**: `spawnRunnerChild` starts a runner's CLI through the agent
  daemon when one is reachable, else as a plain child; `killChild`,
  `hasExited`.
- **Agent daemon** (`AgentDaemon` from `@argus/agent-runner/daemon`, client
  side in `agentd/connection`): a separate process that owns agent children so
  they survive a host restart or update. Its socket (`agentd.sock`) and records
  (`agents/`) live in `$ARGUS_HOME`.

Depends on `@argus/host-kit` only: logging, `ARGUS_HOME`, and the bus (a
failed one-shot emits a `notification` event).

## What stays in `@argus/host`

The agent service (`services/agent/`: conversations, transcripts, permissions
UI, sessions) and the runner registry (`services/llm/registry.ts`, which
builds `ClaudeCodeRunner` with the app settings). Both read `appState`
across dozens of files. The Codex and ACP runners also stay there for now:
they lean on the host's MCP config and terminal helpers. An embedder that
wants its own orchestration builds on `ClaudeCodeRunner` directly; one that
wants Argus's agents (chat history, the agent panel) keeps using the host's
`launchAgent`.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
