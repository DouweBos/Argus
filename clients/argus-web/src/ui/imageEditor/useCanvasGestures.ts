/** Turns pointer drags on the editor's canvas into edits, one tool at a time. */

import {
  type CropAspect,
  type CropHandle,
  clampPoint,
  dragCrop,
  type FractionPoint,
  type FractionRect,
  type ImageEdits,
  isSlip,
  isStrokeSlip,
  isThin,
  MIN_DRAG_PX,
  rectBetween,
} from "@argus/client-core";
import type { ImageEditorDraft, ImageEditorTool, StageSize } from "@argus/peacock";
import { useRef, useState } from "react";

interface Drag {
  start: FractionPoint;
  handle: CropHandle | null;
  crop: FractionRect;
}

export function useCanvasGestures({
  tool,
  edits,
  aspect,
  image,
  preview,
  commit,
  addMark,
}: {
  tool: ImageEditorTool;
  edits: ImageEdits;
  aspect: CropAspect;
  /** The rotated image's size in pixels. */
  image: StageSize;
  /** Shows edits mid-drag without recording them; null ends it. */
  preview: (edits: ImageEdits | null) => void;
  commit: (edits: ImageEdits) => void;
  addMark: (mark: { kind: "arrow" | "box" | "pin" } & FractionRect) => void;
}) {
  const [draft, setDraft] = useState<ImageEditorDraft | null>(null);
  const drag = useRef<Drag | null>(null);
  const live = useRef<ImageEdits | null>(null);

  const onPointerDown = (point: FractionPoint, handle: CropHandle | null) => {
    const p = clampPoint(point);
    if (tool === "crop" && !handle) {
      return;
    }
    drag.current = { start: p, handle, crop: edits.crop ?? { x: 0, y: 0, width: 1, height: 1 } };
    if (tool === "pin") {
      addMark({ kind: "pin", ...p, width: 0, height: 0 });
      drag.current = null;
    } else if (tool === "draw") {
      setDraft({ kind: "stroke", points: [p] });
    }
  };

  const onPointerMove = (point: FractionPoint) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    const p = clampPoint(point);
    switch (tool) {
      case "crop":
        if (d.handle) {
          const crop = dragCrop(d.crop, d.handle, { x: point.x - d.start.x, y: point.y - d.start.y }, aspect, image);
          live.current = { ...edits, crop };
          preview(live.current);
        }
        break;
      case "box":
      case "redact":
        setDraft({ kind: tool, rect: rectBetween(d.start, p) });
        break;
      case "arrow":
        setDraft({ kind: "arrow", tail: d.start, head: p });
        break;
      case "draw":
        setDraft((prev) => ({
          kind: "stroke",
          points: [...(prev?.kind === "stroke" ? prev.points : [d.start]), p],
        }));
        break;
      case "pin":
        break;
    }
  };

  const onPointerUp = (point: FractionPoint, stage: StageSize) => {
    const d = drag.current;
    drag.current = null;
    setDraft(null);
    if (!d) {
      return;
    }
    const p = clampPoint(point);
    if (tool === "crop") {
      if (live.current) {
        commit(live.current);
        live.current = null;
        preview(null);
      }

      return;
    }
    if (tool === "draw") {
      const points = draft?.kind === "stroke" ? [...draft.points, p] : [d.start, p];
      if (!isStrokeSlip(points, stage, MIN_DRAG_PX)) {
        commit({ ...edits, strokes: [...edits.strokes, points] });
      }

      return;
    }
    if (tool === "arrow") {
      const vector = { x: d.start.x, y: d.start.y, width: p.x - d.start.x, height: p.y - d.start.y };
      if (!isSlip(vector, stage, MIN_DRAG_PX)) {
        addMark({ kind: "arrow", ...vector });
      }

      return;
    }
    const rect = rectBetween(d.start, p);
    if (isThin(rect, stage, MIN_DRAG_PX)) {
      return;
    }
    if (tool === "redact") {
      commit({ ...edits, redactions: [...edits.redactions, rect] });
    } else if (tool === "box") {
      addMark({ kind: "box", ...rect });
    }
  };

  return { draft, onPointerDown, onPointerMove, onPointerUp };
}
