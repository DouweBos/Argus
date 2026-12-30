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
  `loadConversationByRunnerSession`. Layout of a project's history folder:
  - `index.json` — one summary per chat, for listing without reading chats
  - `{id}/manifest.json` — the chat's summary, `agentdOffset` and its parts
  - `{id}/part-NNNN-REV.jsonl` — one message per line, about 500 messages or
    20 MB a part. A part closes once its messages are finished and never
    changes after; a save rewrites only the open part and the manifest, and
    every file is renamed into place
  - `blobs/{sha256}.{ext}` — image data from messages, written once and shared;
    the saved message keeps `blob` (the file name) and `ref` instead of `data`.
    Deleting a chat removes the blobs no other chat or live agent uses

  A chat saved as one `{id}.json` (before parts) is converted the first time
  it's loaded or saved, read in chunks so its size doesn't matter; the old file
  goes once the parts read back. `scripts/rebuild-chat.ts` rebuilds a chat from
  its Claude Code session log.

- **Images**: messages hold images as `ref`s (`sha256`, `bytes`, `width`,
  `height`), never base64, once stored: loading a chat gives refs, and
  `configureLiveImages` has the live layer store inline images as they arrive
  (`storeMessageImages`). `readChatImage(repoRoot, sha256, offset)` serves the
  bytes in `CHAT_IMAGE_CHUNK` pieces, refusing anything but a 64-hex sha the
  store holds; `resolveMessageImages` puts the bytes back for whatever needs
  them inline (a JSON export, an older client). `toRemoteMessage(m, refs)`
  adds the ref to `RemoteImageRef` for clients that declared `image_refs`.
- **Types**: `AgentConversation`, `ConversationMessage`, `LlmStreamEvent`, …

What feeds it stays with the embedder: Argus's agent service
(`services/agent/conversation/hostDriver.ts`) routes runner events into the
reducer, decides when to save and generates titles.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
