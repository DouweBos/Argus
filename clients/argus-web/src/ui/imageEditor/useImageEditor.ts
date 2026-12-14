/** The image editor's state: its edits with undo and redo, the tool, the aspect and the rotated image. */

import {
  commitEdit,
  type CropAspect,
  EMPTY_IMAGE_EDITS,
  type FractionRect,
  fitAspect,
  type ImageEdits,
  type ImageMarkKind,
  redoEdit,
  rotateLeft,
  rotatedSize,
  startHistory,
  undoEdit,
} from "@argus/client-core";
import type { ImageEditorTool } from "@argus/peacock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadImage, renderRotated } from "../../lib/imageEditor/flatten";

/** The original image and one rendering of it per rotation, made on demand. */
function useRotatedImage(url: string, rotation: ImageEdits["rotation"]) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [rendered, setRendered] = useState<Partial<Record<number, string>>>({});
  const made = useRef<string[]>([]);

  useEffect(() => {
    let live = true;
    loadImage(url)
      .then((img) => live && setImage(img))
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [url]);

  useEffect(() => {
    if (!image || rotation === 0 || rendered[rotation]) {
      return;
    }
    let live = true;
    renderRotated(image, rotation)
      .then((u) => {
        if (live) {
          made.current.push(u);
          setRendered((r) => ({ ...r, [rotation]: u }));
        } else {
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [image, rotation, rendered]);

  useEffect(() => {
    const list = made.current;

    return () => list.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const size = image
    ? rotatedSize(image.naturalWidth, image.naturalHeight, rotation)
    : null;
  const src = rotation === 0 ? url : rendered[rotation];

  return src && size ? { src, size } : null;
}

export function useImageEditor(url: string, initial: ImageEdits | undefined) {
  const [history, setHistory] = useState(() => startHistory(initial ?? EMPTY_IMAGE_EDITS));
  const [live, setLive] = useState<ImageEdits | null>(null);
  const [tool, setTool] = useState<ImageEditorTool>("pin");
  const [aspect, setAspectState] = useState<CropAspect>("free");
  const [focused, setFocused] = useState<string | null>(null);
  const edits = live ?? history.present;
  const image = useRotatedImage(url, edits.rotation);
  const size = useMemo(() => image?.size ?? { width: 1, height: 1 }, [image]);

  const commit = useCallback((next: ImageEdits, coalesce: string | null = null) => {
    setHistory((h) => commitEdit(h, next, coalesce));
  }, []);

  const addMark = useCallback(
    (mark: { kind: ImageMarkKind } & FractionRect) => {
      const id = crypto.randomUUID();
      commit({ ...edits, marks: [...edits.marks, { ...mark, id, note: "" }] });
      setFocused(id);
    },
    [commit, edits],
  );

  const setNote = (id: string, note: string) =>
    commit(
      { ...edits, marks: edits.marks.map((m) => (m.id === id ? { ...m, note } : m)) },
      `note:${id}`,
    );

  const removeMark = (id: string) =>
    commit({ ...edits, marks: edits.marks.filter((m) => m.id !== id) });

  const setAspect = (next: CropAspect) => {
    setAspectState(next);
    const crop = fitAspect(edits.crop ?? { x: 0, y: 0, width: 1, height: 1 }, next, size);
    commit({ ...edits, crop });
  };

  const resetCrop = () =>
    commit({
      ...edits,
      crop: aspect === "free" ? null : fitAspect({ x: 0, y: 0, width: 1, height: 1 }, aspect, size),
    });

  return {
    edits,
    image,
    size,
    tool,
    setTool,
    aspect,
    setAspect,
    resetCrop,
    focused,
    setFocused,
    commit,
    preview: setLive,
    addMark,
    setNote,
    removeMark,
    rotate: () => commit(rotateLeft(edits)),
    clearAll: () => commit(EMPTY_IMAGE_EDITS),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: () => setHistory(undoEdit),
    redo: () => setHistory(redoEdit),
  };
}
