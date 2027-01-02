/**
 * The web client's one `ChatImageCache`: chat images fetched by sha256 through
 * `agents.chat_image` (or by id from an older computer), kept in memory and in
 * the browser's Cache Storage. Views read it through `useChatImages`.
 */

import { useEffect, useReducer } from "react";
import {
  ChatImageCache,
  type ChatImageRef,
  type ChatImageScope,
  type ChatImageState,
  cacheStorageImageStore,
  chatImageKey,
  imageSizeBucket,
  localImageKey,
} from "@argus/client-core";
import { RemoteError } from "@argus/remote-client";
import { request } from "../lib/request";
import { capture } from "../telemetry/telemetry";
import { currentTransport } from "./connection";

/** A 4 MiB piece over a slow tunnel takes longer than the default 15 s. */
const CHUNK_TIMEOUT_MS = 60_000;

function transport() {
  const t = currentTransport();
  if (!t) {
    throw new RemoteError("offline", "not connected");
  }

  return t;
}

export const chatImages = new ChatImageCache({
  loader: {
    local: (scope, path, offset, version) =>
      request(
        transport(),
        "agents.local_image",
        {
          ...("agentId" in scope
            ? { agent_id: scope.agentId }
            : { repo_root: scope.repoRoot }),
          path,
          ...(offset > 0 ? { offset } : {}),
          ...(version ? { version } : {}),
        },
        { timeoutMs: CHUNK_TIMEOUT_MS, background: true },
      ),
    chunk: (scope, sha256, offset) =>
      request(
        transport(),
        "agents.chat_image",
        {
          ...("agentId" in scope
            ? { agent_id: scope.agentId }
            : { repo_root: scope.repoRoot }),
          sha256,
          ...(offset > 0 ? { offset } : {}),
        },
        { timeoutMs: CHUNK_TIMEOUT_MS, background: true },
      ),
    byId: (scope, imageId) =>
      "agentId" in scope
        ? request(
            transport(),
            "agents.image",
            { agent_id: scope.agentId, image_id: imageId },
            { background: true },
          )
        : request(
            transport(),
            "agents.stopped_image",
            {
              repo_root: scope.repoRoot,
              history_id: scope.historyId,
              image_id: imageId,
            },
            { background: true },
          ),
  },
  persistent: cacheStorageImageStore(),
  onFailure: ({ reason, retry, bytes, source }) =>
    capture("web_image_fetch_failed", {
      reason,
      retry,
      size_bucket: imageSizeBucket(bytes),
      source,
    }),
});

/** A chat image as a view draws it. */
export interface ChatImageView {
  ref: ChatImageRef;
  /** Undefined until it's asked for: draw it as loading. */
  state: ChatImageState | undefined;
  load: () => void;
  retry: () => void;
}

/** Each image's state, re-rendering as any of them loads, fails or is evicted. */
export function useChatImages(
  scope: ChatImageScope,
  refs: readonly ChatImageRef[],
): ChatImageView[] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const keys = refs.map((r) => chatImageKey(scope, r));
  const joined = keys.join("\n");
  useEffect(() => {
    const offs = joined
      .split("\n")
      .filter(Boolean)
      .map((k) => chatImages.subscribe(k, bump));

    return () => offs.forEach((off) => off());
  }, [joined]);

  return refs.map((ref, i) => ({
    ref,
    state: chatImages.state(keys[i] as string),
    load: () => chatImages.load(scope, ref),
    retry: () => chatImages.retry(scope, ref),
  }));
}

export function useChatImage(
  scope: ChatImageScope,
  ref: ChatImageRef,
): ChatImageView {
  return useChatImages(scope, [ref])[0] as ChatImageView;
}

/** An image file an agent shows by path, as a view draws it. */
export interface LocalImageView {
  path: string;
  state: ChatImageState | undefined;
  load: () => void;
  retry: () => void;
}

/** Each path's state, re-rendering as any of them loads, fails or changes. */
export function useLocalImages(
  scope: ChatImageScope,
  paths: readonly string[],
): LocalImageView[] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const keys = paths.map((p) => localImageKey(scope, p));
  const joined = keys.join("\n");
  useEffect(() => {
    const offs = joined
      .split("\n")
      .filter(Boolean)
      .map((k) => chatImages.subscribe(k, bump));

    return () => offs.forEach((off) => off());
  }, [joined]);

  return paths.map((path, i) => ({
    path,
    state: chatImages.state(keys[i] as string),
    load: () => chatImages.loadLocal(scope, path),
    retry: () => chatImages.retryLocal(scope, path),
  }));
}

/** Signing out or switching computers: nothing of the last one stays in memory. */
export function resetChatImages(): void {
  chatImages.clear();
}
