# @argus/conversation

Turns a coding agent's `stream-json` output into the conversation every client
renders, and into the transcript the gateway serves.

- **Reducer**: `emptyConversation`, `reduceEvent(conversation, event)`,
  `withUserMessage`, `withSystemMessage`, `withNote`, `withCapabilities`,
  `withPermissionPending`, `fromSavedMessages` (a saved chat back into a
  conversation), `deriveTitle`. Background tasks, subagents, prompts and
  self-started turns (`background`, `tasks`, `prompts`, `wake`) fold in here.
  Pure: no I/O, no host state.
- **Notes**: `withNote(conversation, text, kind = "info")` appends a muted
  note (`role: "system"`, `note: { kind }`, `kind` one of `limit`, `account`,
  `info`). Clients draw it like a divider, never as the agent's reply; the
  wire carries it as `RemoteMessage.note` with the text in `text_blocks[0]`.
- **Live**: `seedLive` / `setLive` / `dropLive` hold each agent's current
  conversation and emit `agent:transcript:<id>` deltas on the
  `@argus/host-kit` bus (`diffMessages`, `diffMeta`); `liveConversation`,
  `liveMeta`, `liveCursor`, `readConversation`, `stageConversation`.
- **Wire**: `transcriptPage`, `toRemoteTranscriptDelta`, `toRemoteTasks`,
  `toRemoteTodos`, `findImage` — `agents.transcript`, `agents.image` and the
  `agent.transcript` event.
- **Chat history**: `configureChatHistory({ dir, enabled })`, then
  `saveConversation`, `loadHistoryIndex`, `loadConversation`,
  `loadConversationByRunnerSession` — one JSON file per chat plus an index.
- **Types**: `AgentConversation`, `ConversationMessage`, `LlmStreamEvent`, …

What feeds it stays with the embedder: Argus's agent service
(`services/agent/conversation/hostDriver.ts`) routes runner events into the
reducer, decides when to save and generates titles.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
