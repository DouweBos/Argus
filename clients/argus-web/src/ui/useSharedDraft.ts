/**
 * The agent composer's text and images, shared with the user's other devices
 * through the host (spec/composites/shared-drafts.md). Another device's text
 * lands in the textarea in place: never focused, caret kept.
 */

import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from "react";
import type { DraftImage } from "../lib/composerDraftWire";
import { flattenImage } from "../lib/imageEditor/flatten";
import type { PendingImage } from "../lib/images";
import {
  closeComposerDraft,
  composerDraft,
  composerDraftSent,
  composerImageFlattened,
  openComposerDraft,
  setComposerImages,
  typeComposerText,
  useComposerDraftsStore,
} from "../stores/composerDrafts";

const NO_IMAGES: DraftImage[] = [];

/** Replace the text without focusing it; a focused caret stays where it was, clamped. */
export function replaceKeepingCaret(
  el: HTMLTextAreaElement,
  text: string,
): void {
  const focused = el.ownerDocument.activeElement === el;
  const { selectionStart, selectionEnd } = el;
  el.value = text;
  if (focused) {
    el.setSelectionRange(
      Math.min(selectionStart, text.length),
      Math.min(selectionEnd, text.length),
    );
  }
}

export function useSharedDraft(
  agentId: string,
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  /** The text changed from elsewhere: resize, recount. */
  onTextApplied: () => void,
): {
  images: PendingImage[];
  setImages: Dispatch<SetStateAction<PendingImage[]>>;
  /** The text the composer should open with. */
  initialText: () => string;
  typed: (text: string) => void;
  sent: () => void;
} {
  const applied = useRef(onTextApplied);
  applied.current = onTextApplied;

  useEffect(() => {
    openComposerDraft(agentId);

    return () => closeComposerDraft(agentId);
  }, [agentId]);

  const images = useComposerDraftsStore(
    (s) => s.byAgent[agentId]?.images ?? NO_IMAGES,
  );
  const epoch = useComposerDraftsStore(
    (s) => s.byAgent[agentId]?.textEpoch ?? 0,
  );

  useEffect(() => {
    const el = textareaRef.current;
    const { text } = composerDraft(agentId);
    if (!el || el.value === text) {
      return;
    }
    replaceKeepingCaret(el, text);
    applied.current();
  }, [agentId, epoch, textareaRef]);

  // Another device's edits arrive as data: bake them in, as this tab's editor would.
  const flattening = useRef(new WeakSet<DraftImage>());
  useEffect(() => {
    for (const image of images) {
      const { edits } = image;
      if (!edits || image.edited || flattening.current.has(image)) {
        continue;
      }
      flattening.current.add(image);
      flattenImage(image.previewUrl, image.attachment.media_type, edits)
        .then((edited) =>
          composerImageFlattened(agentId, image.id, edits, edited),
        )
        .catch(() => {});
    }
  }, [agentId, images]);

  const setImages = useCallback<Dispatch<SetStateAction<PendingImage[]>>>(
    (action) => {
      const current = composerDraft(agentId).images;
      const next = typeof action === "function" ? action(current) : action;
      setComposerImages(agentId, next);
    },
    [agentId],
  );

  return {
    images,
    setImages,
    initialText: useCallback(() => composerDraft(agentId).text, [agentId]),
    typed: useCallback((text) => typeComposerText(agentId, text), [agentId]),
    sent: useCallback(() => composerDraftSent(agentId), [agentId]),
  };
}
