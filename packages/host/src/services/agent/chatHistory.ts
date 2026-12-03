import { configureChatHistory } from "@argus/conversation/chatHistory";
import { loadAppSettings } from "../appSettings/store";
import { CHAT_HISTORY_DIR, sidecarPath } from "../session/sidecars";

configureChatHistory({
  dir: (repoRoot) => sidecarPath(repoRoot, CHAT_HISTORY_DIR),
  // The `save_chat_history` app setting, on by default.
  enabled: () => loadAppSettings().save_chat_history !== false,
});

export * from "@argus/conversation/chatHistory";
