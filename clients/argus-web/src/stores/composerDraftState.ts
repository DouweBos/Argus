/**
 * The state behind shared composer drafts (spec/composites/shared-drafts.md):
 * the store, its cached reads and writes, and the timers both sides share.
 */

import { create } from "zustand";
import { type DraftTextSync, initialDraftTextSync } from "@argus/client-core";
import type { ComposerDraftElement } from "@argus/remote-protocol";
import type { DraftImage } from "../lib/composerDraftWire";
import { revokePendingImage } from "../lib/images";
import { readCache, writeCache } from "./composerDraftCache";

export interface SharedDraft {
  text: string;
  images: DraftImage[];
  elements: ComposerDraftElement[];
  /** Typed here since the last text write the host answered. */
  textDirty: boolean;
  /** Image ids the host last confirmed. */
  syncedImageIds: string[];
  /** Images whose edits changed here and haven't reached the host. */
  dirtyEditIds: string[];
  elementsDirty: boolean;
  sync: DraftTextSync;
  /** Goes up when the text changes from outside the textarea, so the composer shows it. */
  textEpoch: number;
}

interface ComposerDraftsState {
  byAgent: Record<string, SharedDraft>;
}

export const useComposerDraftsStore = create<ComposerDraftsState>()(() => ({
  byAgent: {},
}));

/** This tab's writes, so their echo on `agent.composer_draft` is skipped. */
export const DRAFT_ORIGIN = crypto.randomUUID();

export const EMPTY_DRAFT: SharedDraft = {
  text: "",
  images: [],
  elements: [],
  textDirty: false,
  syncedImageIds: [],
  dirtyEditIds: [],
  elementsDirty: false,
  sync: initialDraftTextSync(),
  textEpoch: 0,
};

export const pushTimers = new Map<string, ReturnType<typeof setTimeout>>();
export const holdTimers = new Map<string, ReturnType<typeof setTimeout>>();
export const openCount = new Map<string, number>();

/** The agent's draft, read from the cache the first time. */
export function composerDraft(agentId: string): SharedDraft {
  const current = useComposerDraftsStore.getState().byAgent[agentId];
  if (current) {
    return current;
  }
  const loaded = readCache(agentId, EMPTY_DRAFT);
  useComposerDraftsStore.setState((s) => ({
    byAgent: { ...s.byAgent, [agentId]: loaded },
  }));

  return loaded;
}

export function update(
  agentId: string,
  change: (d: SharedDraft) => SharedDraft,
  { images = false }: { images?: boolean } = {},
): SharedDraft {
  const next = change(composerDraft(agentId));
  useComposerDraftsStore.setState((s) => ({
    byAgent: { ...s.byAgent, [agentId]: next },
  }));
  writeCache(agentId, next, images);

  return next;
}

/** Revoke the previews of images that left, or whose flattened copy was replaced. */
export function releaseReplaced(
  before: DraftImage[],
  after: DraftImage[],
): void {
  const kept = new Map(after.map((i) => [i.id, i]));
  for (const old of before) {
    const now = kept.get(old.id);
    if (!now) {
      revokePendingImage(old);
    } else if (old.edited && now.edited !== old.edited) {
      URL.revokeObjectURL(old.edited.previewUrl);
    }
  }
}

export function clearTimer(
  timers: Map<string, ReturnType<typeof setTimeout>>,
  agentId: string,
): void {
  const t = timers.get(agentId);
  if (t !== undefined) {
    clearTimeout(t);
    timers.delete(agentId);
  }
}
