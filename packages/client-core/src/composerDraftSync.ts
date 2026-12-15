/**
 * The rules a composer follows to share its draft through the host
 * (spec/composites/shared-drafts.md). Pure, so every client can test them; the
 * Mac/iPhone (`ComposerDraftSync.swift`) and Android/desktop
 * (`ComposerDraftSync.kt`) ports keep the same names and cases.
 */

/** A remote text change waits this long after the last local keystroke. */
export const DRAFT_HOLD_MS = 2000;
/** Local typing reaches the host this long after the last keystroke. */
export const DRAFT_PUSH_DEBOUNCE_MS = 300;

export interface DraftTextSync {
  /** The host's text revision this client last applied or wrote. */
  rev: number;
  /** Epoch ms of the last local keystroke; 0 for none. */
  lastTypedAt: number;
  /** A remote text held while the user types, and the local text when it came. */
  held: { text: string; rev: number; localAtHold: string } | null;
}

export const initialDraftTextSync = (rev = 0): DraftTextSync => ({
  rev,
  lastTypedAt: 0,
  held: null,
});

export function noteLocalTyping(s: DraftTextSync, now: number): DraftTextSync {
  return { ...s, lastTypedAt: now };
}

/** The local user typed within the hold window. */
export function isTyping(s: DraftTextSync, now: number): boolean {
  return s.lastTypedAt > 0 && now - s.lastTypedAt < DRAFT_HOLD_MS;
}

export type RemoteTextDecision =
  /** Show `text` in place, keeping focus and caret. */
  | { kind: "apply"; text: string }
  /** Wait until the user is idle, then call `resolveHeldText`. */
  | { kind: "hold"; at: number }
  /** Older than what this client has, or already shown: nothing to do. */
  | { kind: "ignore" };

/** A `text` change from another client arrived. */
export function receiveRemoteText(
  s: DraftTextSync,
  remote: { text: string; rev: number },
  localText: string,
  now: number,
): { state: DraftTextSync; decision: RemoteTextDecision } {
  if (remote.rev <= s.rev) {
    return { state: s, decision: { kind: "ignore" } };
  }
  if (remote.text === localText) {
    return {
      state: { ...s, rev: remote.rev, held: null },
      decision: { kind: "ignore" },
    };
  }
  if (isTyping(s, now)) {
    // A second change while held replaces the first, keeping the text the hold began with.
    const localAtHold = s.held?.localAtHold ?? localText;

    return {
      state: { ...s, held: { ...remote, localAtHold } },
      decision: { kind: "hold", at: s.lastTypedAt + DRAFT_HOLD_MS },
    };
  }

  return {
    state: { ...s, rev: remote.rev, held: null },
    decision: { kind: "apply", text: remote.text },
  };
}

export type HeldTextDecision =
  | { kind: "apply"; text: string }
  | { kind: "none" }
  /** The local text changed since the hold: it wins and goes to the host. */
  | { kind: "push"; text: string }
  /** Still typing: check again at `at`. */
  | { kind: "wait"; at: number };

/** The hold timer fired. */
export function resolveHeldText(
  s: DraftTextSync,
  localText: string,
  now: number,
): { state: DraftTextSync; decision: HeldTextDecision } {
  if (!s.held) {
    return { state: s, decision: { kind: "none" } };
  }
  if (isTyping(s, now)) {
    return {
      state: s,
      decision: { kind: "wait", at: s.lastTypedAt + DRAFT_HOLD_MS },
    };
  }
  const { held } = s;
  const state = { ...s, rev: Math.max(s.rev, held.rev), held: null };

  return localText !== held.localAtHold
    ? { state, decision: { kind: "push", text: localText } }
    : { state, decision: { kind: "apply", text: held.text } };
}

/** The host answered a text write with its revision; a held change older than it lost. */
export function notePushed(s: DraftTextSync, rev: number): DraftTextSync {
  const held = s.held && s.held.rev > rev ? s.held : null;

  return { ...s, rev: Math.max(s.rev, rev), held };
}

/**
 * Opening the composer, or reconnecting: the host's draft against the copy
 * this device kept. Text: local edits not yet pushed win (last writer), else
 * the host's. Images merge by id: the host's set, plus what was attached here
 * and never reached it, minus what was removed here; an id this device saw on
 * the host that is gone there was removed elsewhere, so it goes here too.
 */
export function mergeDraftOnLoad<I extends { id: string }, E>(input: {
  host: { text: string; images: I[]; elements: E[] };
  local: {
    text: string;
    /** Typed here since the last push the host answered. */
    textDirty: boolean;
    images: I[];
    /** Ids this device last saw on the host. */
    syncedImageIds: string[];
    /** Ids whose edits changed here since the last push. */
    dirtyEditIds: string[];
    elements: E[];
    elementsDirty: boolean;
  };
}): {
  text: string;
  images: I[];
  elements: E[];
  push: {
    text: string | null;
    addImages: I[];
    removeImageIds: string[];
    editImageIds: string[];
    elements: E[] | null;
  };
} {
  const { host, local } = input;
  const synced = new Set(local.syncedImageIds);
  const localIds = new Set(local.images.map((i) => i.id));
  const hostIds = new Set(host.images.map((i) => i.id));
  const removeImageIds = host.images
    .filter((i) => synced.has(i.id) && !localIds.has(i.id))
    .map((i) => i.id);
  const removed = new Set(removeImageIds);
  const addImages = local.images.filter(
    (i) => !hostIds.has(i.id) && !synced.has(i.id),
  );
  const images = [
    ...host.images
      .filter((i) => !removed.has(i.id))
      .map((i) =>
        local.dirtyEditIds.includes(i.id)
          ? (local.images.find((l) => l.id === i.id) ?? i)
          : i,
      ),
    ...addImages,
  ];
  const editImageIds = local.dirtyEditIds.filter(
    (id) => hostIds.has(id) && !removed.has(id),
  );

  return {
    text: local.textDirty ? local.text : host.text,
    images,
    elements: local.elementsDirty ? local.elements : host.elements,
    push: {
      text: local.textDirty && local.text !== host.text ? local.text : null,
      addImages,
      removeImageIds,
      editImageIds,
      elements: local.elementsDirty ? local.elements : null,
    },
  };
}
