# @argus/claude-accounts

Claude Code accounts and plan limits, and what an agent does when it runs out.

- **Account store** (`accounts`): `listClaudeAccounts`, `getActiveAccountId`,
  `setActiveAccount`, `upsertClaudeAccount`, `renameClaudeAccount`,
  `removeClaudeAccount`, `createPendingAccount`, `ensureDefaultAccountSeeded`.
  Each account gets its own credential namespace and `CLAUDE_CONFIG_DIR`
  under `<dataDir>/claude-accounts/<id>/`, linked back to `~/.claude` for
  everything but the identity. `envForAccount(id)` is the env a `claude`
  child runs with; `applyActiveAccountToProcessEnv()` points this process at
  the active one; `resolveAccountForSession({ claude_account_id })` picks a
  session's account. Run outcomes: `classifyStreamLine`, `classifyRunFailure`,
  `recordAuthOutcome`, `accountFallbackOrder`.
- **Sign-in** (`login`, `accountActions`, `probe`): `claudeLoginStart`,
  `claudeLoginSubmitCode`, `claudeLoginCancel`, `claudeAddAccount`,
  `claudeLogout`, `getClaudeAuthStatus`; the switcher's
  `listClaudeAccountsState`, `switchClaudeAccount`, `forgetClaudeAccount`,
  `relabelClaudeAccount`; `probeAccountAuth` and `recheckFlaggedAccounts`.
- **Plan limits** (`limits`, `runnerLimits`): `getClaudeUsageLimits`,
  `getAccountLimits(id)`, `cachedAccountLimits`, `onClaudeAccountLimits`, and
  `noteUsageRateLimitLine(accountId, line)` for a running agent's fresher
  numbers. Codex, Cursor, Grok, OpenCode Go and Antigravity through
  `getRunnerUsageLimits`, `getRunnerLimits`, `onRunnerUsageLimits`;
  `getUsageLimits` is both. Window parsing (`limitWindows`, `runnerWindows`)
  is pure.
- **Usage warnings** (`usageWarnings`, `usageWarningService`):
  `startUsageWarnings()` / `stopUsageWarnings()` warn once per window when a
  plan in use passes the threshold; the rules (`dueWarnings`, `warningText`)
  are pure.
- **Agent policies**, over the embedder's agents:
  - Pin and switch (`accountSwitch`): `pinSessionAccount`,
    `switchSessionClaudeAccount(sessionId, accountId, agentId?)` — at once
    when idle, at the end of the turn when busy, resuming its conversation.
  - Auto-continue (`limitResume`): feed `noteRateLimitLine` and `noteLimitHit`
    from the stream and `onTurnResult` on every `result`; `cancelLimitResume`
    on any other send, `dismissLimitResume`, `forgetLimitResume` on exit.
    `isLimitStalled`, `limitResumeAt`, `onLimitStall`.
  - Hand off (`limitHandoff`): `limitHandoffAccounts(agentId)` (the limit
    card's rows), `handoffAgentToAccount(agentId, accountId)` (optionally with its stalled children), `noteLimitStallStarted`.
  - Auto-switch (`limitAutoSwitch`): `startLimitAutoSwitch()` moves a stalled
    agent to the account with the most room when its policy allows.
- **Tests**: `fakeAgentHost()` is an in-memory `AccountAgentHost`.

## What the embedder provides

`configureClaudeAccounts({ … })` merges into the defaults; call it before
anything else runs.

| Field                 | Default                       | What it is                                                                                                                                                      |
| --------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dataDir()`           | `argusHomeDir()` (`~/.argus`) | Holds `claude-accounts.json`, `claude-accounts/<id>/` and `usage-warnings.json`. The keychain entry hashes the namespace path, so moving it signs accounts out. |
| `emit(channel, data)` | `@argus/host-kit`'s bus       | Every event below.                                                                                                                                              |
| `runners`             | none installed                | `label(id)` and `available()` for the other runners' plan limits.                                                                                               |
| `usageWarningPercent` | `undefined` (90%)             | The warning threshold; `0` turns warnings off.                                                                                                                  |
| `notifyUsageWarning`  | dropped                       | Show `{ title, body, switchTo }`; `switchTo` is an account with room, for a Switch action that calls `switchClaudeAccount`.                                     |
| `agents`              | none (policies throw)         | An `AccountAgentHost`, below. Only the agent policies need it.                                                                                                  |

Secrets never pass through here: each account's credentials stay in the
Claude CLI's own store (the keychain, or `.credentials.json`), namespaced by
the directory. Telemetry goes through `@argus/host-kit`'s `capture`; set
`setTelemetrySink` to receive it.

`AccountAgentHost` is the embedder's agents as the policies see them:

- `agent(id)` / `agents()`: an `AccountAgent` (`agentId`, `sessionId`, `parentAgentId`, `runnerId`, `status`, `accountId`, `busy`). `status` is `idle` between turns and `stopped`
  or `error` once gone; `accountId` is the account baked in at spawn.
- `sessionAccount(sessionId)` / `setSessionAccount(sessionId, accountId, reason)`: the pin, stored by the embedder. Drop anything
  pre-spawned on the old account on `pin`.
- `limitPolicy(agentId)`: `{ autoContinue, autoSwitchAccount }`, the
  project's opt-ins.
- `onTurnEnd(agentId, done)`: call `done(status)` once when the current turn
  ends, even across a respawn.
- `conversation(agentId)`: `{ hasHistory, resumeRef }` for `--resume`.
- `respawn(agentId, { resumeRef })`: the spawn hook. Restart the agent in
  place with `envForAccount(resolveAccountForSession(pin))`, keeping its
  model, and set its `accountId`.
- `sendMessage(agentId, text)`: send a user turn ("continue").

## Events

| Channel                          | Payload                                               |
| -------------------------------- | ----------------------------------------------------- |
| `claude-auth:accounts-changed`   | `{}`                                                  |
| `claude-auth:login-result`       | `{ ok, error? }`                                      |
| `claude-auth:login-needs-code`   | `{}`                                                  |
| `usage:limits-changed`           | `ClaudeAccountLimits`                                 |
| `agent:account:<agentId>`        | the account it moved to                               |
| `agent:limit-stall:<agentId>`    | `true` / `false`                                      |
| `agent:limit-resume:<agentId>`   | unix ms of the pending continue, or `null`            |
| `agent:remote-message:<agentId>` | `{ message, author: "Argus" }` for a continue it sent |
| `agent:note:<agentId>`           | `{ text, kind }`: a muted chat note, below            |

A limit leaves a note in the chat: `Continuing at 14:00` (`kind: "limit"`)
when a continue is scheduled, `Switched to the Work account`
(`kind: "account"`) when a handoff moves the agent. Append it with
`withNote(conversation, text, kind)` from `@argus/conversation` so every
Argus chat view draws it muted; `continueNoteText` and `switchedNoteText`
build the same text for a runner that posts its own.

## What stays in `@argus/host`

The adapter over `appState` (`services/agent/accountAgents.ts`, configured
when the agent service loads), the host's own settings and notification
wiring (`services/usage/claudeAccounts.ts`), the commands and gateway
methods, and the token-cost ledger (`services/usage/`: transcript readers,
pricing, `usagePrices`), which reads transcripts rather than accounts.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
