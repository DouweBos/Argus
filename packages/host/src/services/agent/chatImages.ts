import {
  readChatImage,
  storeMessageImages,
} from "@argus/conversation/chatImages";
import {
  configureLiveImages,
  readConversation,
} from "@argus/conversation/live";
import { showsImage } from "@argus/conversation/transcript";
import type { ChatImageChunk } from "@argus/remote-protocol";
import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";
// Configures where each project's history (and its blobs) lives.
import "./chatHistory";

export {
  CHAT_IMAGE_CHUNK,
  readChatImage,
  resolveMessageImages,
} from "@argus/conversation/chatImages";

/** The project whose history (and blob store) an agent's chat belongs to. */
export function agentRepoRoot(agentId: string): string | null {
  const sessionId = appState.agents.get(agentId)?.sessionId;

  return sessionId
    ? (appState.sessions.get(sessionId)?.repo_root ?? null)
    : null;
}

/** Live conversations keep images as refs into their project's blob store from here on. */
export function startChatImages(): void {
  configureLiveImages((agentId, message) => {
    const repoRoot = agentRepoRoot(agentId);

    return repoRoot ? storeMessageImages(repoRoot, message) : message;
  });
}

const SHA256 = /^[0-9a-f]{64}$/;

/**
 * A stored chat image by sha256, from a live agent's project or a known repo
 * root. `onlyShown`: the caller may read just this agent's chat, so the image
 * must be one it shows. Throws string errors, as host commands do.
 */
export function chatImage(
  ref: { agentId?: string; repoRoot?: string; onlyShown?: boolean },
  sha256: string,
  offset = 0,
  via: "ipc" | "remote" = "ipc",
): ChatImageChunk {
  if (!SHA256.test(sha256)) {
    capture("chat_image_fetch_failed", { reason: "invalid_sha", via });
    throw "Invalid image sha256";
  }
  try {
    return readFor(ref, sha256, offset);
  } catch (e) {
    capture("chat_image_fetch_failed", { reason: "not_found", via });
    throw e;
  }
}

function readFor(
  ref: { agentId?: string; repoRoot?: string; onlyShown?: boolean },
  sha256: string,
  offset: number,
): ChatImageChunk {
  let repoRoot: string | null = null;
  if (ref.agentId) {
    repoRoot = agentRepoRoot(ref.agentId);
    if (ref.onlyShown) {
      const conv = readConversation(ref.agentId);
      if (!conv || !showsImage(conv, sha256)) {
        throw "Image not found";
      }
    }
  } else if (ref.repoRoot && !ref.onlyShown) {
    repoRoot = ref.repoRoot;
  }
  if (!repoRoot) {
    throw "Image not found";
  }
  const chunk = readChatImage(repoRoot, sha256, offset);
  if (!chunk) {
    throw "Image not found";
  }

  return chunk;
}
