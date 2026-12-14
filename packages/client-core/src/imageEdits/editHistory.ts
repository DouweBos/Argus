/** Undo and redo for the image editor: snapshots of its edits. */

import type { ImageEdits } from "./imageEdits";

export interface EditHistory {
  past: ImageEdits[];
  present: ImageEdits;
  future: ImageEdits[];
  /** Typing in one note coalesces into a single step, keyed by the mark. */
  coalesce: string | null;
}

export function startHistory(present: ImageEdits): EditHistory {
  return { past: [], present, future: [], coalesce: null };
}

/** Records `next` as one step, or folds it into the last one when `coalesce` matches it. */
export function commitEdit(
  h: EditHistory,
  next: ImageEdits,
  coalesce: string | null = null,
): EditHistory {
  if (next === h.present) {
    return h;
  }
  if (coalesce !== null && coalesce === h.coalesce) {
    return { ...h, present: next, future: [] };
  }

  return { past: [...h.past, h.present], present: next, future: [], coalesce };
}

export function undoEdit(h: EditHistory): EditHistory {
  const prev = h.past.at(-1);
  if (!prev) {
    return h;
  }

  return {
    past: h.past.slice(0, -1),
    present: prev,
    future: [h.present, ...h.future],
    coalesce: null,
  };
}

export function redoEdit(h: EditHistory): EditHistory {
  const [next, ...rest] = h.future;
  if (!next) {
    return h;
  }

  return {
    past: [...h.past, h.present],
    present: next,
    future: rest,
    coalesce: null,
  };
}
