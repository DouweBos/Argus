/**
 * Each agent's unsent composer message, shared through the host so it follows
 * the user between devices (spec/composites/shared-drafts.md). This tab's copy
 * is kept in localStorage as the offline cache; the rules are client-core's
 * `composerDraftSync`. Not the agent's streaming reply: that is `drafts.ts`.
 */

import {
  DRAFT_PUSH_DEBOUNCE_MS,
  type DraftTextSync,
  noteLocalTyping,
  receiveRemoteText,
  resolveHeldText,
} from "@argus/client-core";
import type { ComposerDraftChange } from "@argus/remote-protocol";
import {
  assignStrokeIds,
  type DraftImage,
  fromWireImage,
  sameEdits,
  toWireImage,
} from "../lib/composerDraftWire";
import {
  loadComposerDraft,
  pushAdd,
  pushEdits,
  pushRemove,
  pushText,
  resetDraftHostSupport,
} from "./composerDraftHost";
import {
  clearTimer,
  composerDraft,
  DRAFT_ORIGIN,
  holdTimers,
  openCount,
  pushTimers,
  releaseReplaced,
  update,
  useComposerDraftsStore,
} from "./composerDraftState";

export {
  composerDraft,
  DRAFT_ORIGIN,
  type SharedDraft,
  useComposerDraftsStore,
} from "./composerDraftState";
export { DRAFT_METHODS, loadComposerDraft } from "./composerDraftHost";

// --- The composer ----------------------------------------------------------

/** A composer for `agentId` mounted: show the cached copy, then merge the host's. */
export function openComposerDraft(agentId: string): void {
  openCount.set(agentId, (openCount.get(agentId) ?? 0) + 1);
  composerDraft(agentId);
  void loadComposerDraft(agentId);
}

/** Its composer unmounted: typing still waiting on the debounce goes now. */
export function closeComposerDraft(agentId: string): void {
  const n = (openCount.get(agentId) ?? 1) - 1;
  if (n > 0) {
    openCount.set(agentId, n);

    return;
  }
  openCount.delete(agentId);
  if (pushTimers.has(agentId)) {
    void pushText(agentId);
  }
}

/** The user typed: the text reaches the host once they pause. */
export function typeComposerText(agentId: string, text: string): void {
  update(agentId, (d) => ({
    ...d,
    text,
    textDirty: true,
    sync: noteLocalTyping(d.sync, Date.now()),
  }));
  clearTimer(pushTimers, agentId);
  pushTimers.set(
    agentId,
    setTimeout(() => void pushText(agentId), DRAFT_PUSH_DEBOUNCE_MS),
  );
}

/** The composer's new image list: what was added, removed or edited goes to the host now. */
export function setComposerImages(agentId: string, next: DraftImage[]): void {
  const before = composerDraft(agentId).images;
  const prev = new Map(before.map((i) => [i.id, i]));
  const nextIds = new Set(next.map((i) => i.id));
  const removed = before.filter((i) => !nextIds.has(i.id)).map((i) => i.id);
  const added: string[] = [];
  const edited: string[] = [];
  const images = next.map((image) => {
    const old = prev.get(image.id);
    if (old && sameEdits(old.edits, image.edits)) {
      return image;
    }
    const withIds: DraftImage = image.edits
      ? {
          ...image,
          strokeIds: assignStrokeIds(
            image.edits.strokes,
            old?.edits
              ? { strokes: old.edits.strokes, ids: old.strokeIds ?? [] }
              : undefined,
          ),
        }
      : { ...image, strokeIds: undefined };
    (old ? edited : added).push(image.id);

    return withIds;
  });
  update(
    agentId,
    (d) => ({
      ...d,
      images,
      dirtyEditIds: [
        ...d.dirtyEditIds.filter((id) => !removed.includes(id)),
        ...edited.filter((id) => !d.dirtyEditIds.includes(id)),
      ],
    }),
    { images: true },
  );
  const addedImages = images.filter((i) => added.includes(i.id));
  if (addedImages.length > 0) {
    void pushAdd(agentId, addedImages);
  }
  removed.forEach((id) => void pushRemove(agentId, id));
  edited.forEach((id) => void pushEdits(agentId, id));
}

/** Another client's edits, baked into what this tab would send. Nothing goes to the host. */
export function composerImageFlattened(
  agentId: string,
  imageId: string,
  edits: DraftImage["edits"],
  edited: NonNullable<DraftImage["edited"]>,
): void {
  const d = useComposerDraftsStore.getState().byAgent[agentId];
  const image = d?.images.find((i) => i.id === imageId);
  if (!d || !image || image.edits !== edits || image.edited) {
    URL.revokeObjectURL(edited.previewUrl);

    return;
  }
  useComposerDraftsStore.setState((s) => ({
    byAgent: {
      ...s.byAgent,
      [agentId]: {
        ...d,
        images: d.images.map((i) => (i === image ? { ...i, edited } : i)),
      },
    },
  }));
}

/**
 * Sent: cleared here at once. The host clears its copy when it accepts the
 * message and tells the other clients, so nothing goes to it from here.
 */
export function composerDraftSent(agentId: string): void {
  clearTimer(pushTimers, agentId);
  clearTimer(holdTimers, agentId);
  update(
    agentId,
    (d) => ({
      ...d,
      text: "",
      images: [],
      elements: [],
      textDirty: false,
      syncedImageIds: [],
      dirtyEditIds: [],
      elementsDirty: false,
      sync: { ...d.sync, held: null, lastTypedAt: 0 },
      textEpoch: d.textEpoch + 1,
    }),
    { images: true },
  );
}

// --- Another client ----------------------------------------------------------

function applyText(agentId: string, text: string, sync: DraftTextSync): void {
  update(agentId, (d) => ({
    ...d,
    text,
    textDirty: false,
    sync,
    textEpoch: d.textEpoch + 1,
  }));
}

function scheduleHold(agentId: string, at: number): void {
  clearTimer(holdTimers, agentId);
  holdTimers.set(
    agentId,
    setTimeout(() => resolveHold(agentId), Math.max(0, at - Date.now())),
  );
}

function resolveHold(agentId: string): void {
  holdTimers.delete(agentId);
  const d = composerDraft(agentId);
  const { state, decision } = resolveHeldText(d.sync, d.text, Date.now());
  switch (decision.kind) {
    case "apply":
      applyText(agentId, decision.text, state);
      break;
    case "push":
      update(agentId, (cur) => ({ ...cur, sync: state, textDirty: true }));
      void pushText(agentId);
      break;
    case "wait":
      update(agentId, (cur) => ({ ...cur, sync: state }));
      scheduleHold(agentId, decision.at);
      break;
    case "none":
      break;
  }
}

/** `agent.composer_draft`: another client changed the draft. */
export function receiveComposerDraft(change: ComposerDraftChange): void {
  if (change.origin === DRAFT_ORIGIN) {
    return;
  }
  const agentId = change.agent_id;
  const d = composerDraft(agentId);
  switch (change.kind) {
    case "text": {
      const { state, decision } = receiveRemoteText(
        d.sync,
        { text: change.text ?? "", rev: change.text_rev ?? 0 },
        d.text,
        Date.now(),
      );
      if (decision.kind === "apply") {
        applyText(agentId, decision.text, state);
      } else {
        update(agentId, (cur) => ({ ...cur, sync: state }));
        if (decision.kind === "hold") {
          scheduleHold(agentId, decision.at);
        }
      }
      break;
    }
    case "images_added": {
      const have = new Set(d.images.map((i) => i.id));
      const fresh = (change.images ?? [])
        .filter((w) => !have.has(w.id))
        .map((w) => fromWireImage(w));
      const ids = (change.images ?? []).map((w) => w.id);
      update(
        agentId,
        (cur) => ({
          ...cur,
          images: [...cur.images, ...fresh],
          syncedImageIds: [
            ...cur.syncedImageIds.filter((id) => !ids.includes(id)),
            ...ids,
          ],
        }),
        { images: true },
      );
      break;
    }
    case "image_removed": {
      const id = change.image_id;
      releaseReplaced(
        d.images,
        d.images.filter((i) => i.id !== id),
      );
      update(
        agentId,
        (cur) => ({
          ...cur,
          images: cur.images.filter((i) => i.id !== id),
          syncedImageIds: cur.syncedImageIds.filter((s) => s !== id),
          dirtyEditIds: cur.dirtyEditIds.filter((s) => s !== id),
        }),
        { images: true },
      );
      break;
    }
    case "image_edits": {
      const id = change.image_id;
      const images = d.images.map((i) =>
        i.id === id
          ? fromWireImage({ ...toWireImage(i), edits: change.edits ?? null }, i)
          : i,
      );
      releaseReplaced(d.images, images);
      update(
        agentId,
        (cur) => ({
          ...cur,
          images,
          dirtyEditIds: cur.dirtyEditIds.filter((s) => s !== id),
        }),
        { images: true },
      );
      break;
    }
    case "elements":
      update(agentId, (cur) => ({
        ...cur,
        elements: change.picked_elements ?? [],
        elementsDirty: false,
      }));
      break;
    case "cleared":
      clearTimer(pushTimers, agentId);
      clearTimer(holdTimers, agentId);
      releaseReplaced(d.images, []);
      update(
        agentId,
        (cur) => ({
          ...cur,
          text: "",
          images: [],
          elements: [],
          textDirty: false,
          syncedImageIds: [],
          dirtyEditIds: [],
          elementsDirty: false,
          sync: {
            rev: change.text_rev ?? cur.sync.rev,
            lastTypedAt: 0,
            held: null,
          },
          textEpoch: cur.textEpoch + 1,
        }),
        { images: true },
      );
      break;
  }
}

/** Back after a drop: merge again, pushing what was typed offline. */
export function resyncComposerDrafts(): void {
  for (const agentId of openCount.keys()) {
    void loadComposerDraft(agentId);
  }
}

export function resetComposerDrafts(): void {
  pushTimers.forEach(clearTimeout);
  holdTimers.forEach(clearTimeout);
  pushTimers.clear();
  holdTimers.clear();
  resetDraftHostSupport();
  useComposerDraftsStore.setState({ byAgent: {} });
}
