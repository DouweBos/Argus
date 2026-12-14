/** Dragging the image editor's crop frame and shapes, in fractions of the rotated image. */

import {
  type FractionPoint,
  type FractionRect,
  MIN_CROP_PX,
} from "./imageEdits";

export type CropAspect = "1:1" | "4:3" | "16:9" | "free" | "original";

export const CROP_ASPECTS: { value: CropAspect; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "original", label: "Original" },
  { value: "1:1", label: "1:1" },
  { value: "16:9", label: "16:9" },
  { value: "4:3", label: "4:3" },
];

/** Corner or edge handle; `move` drags the whole frame. */
export type CropHandle =
  | "e"
  | "move"
  | "n"
  | "ne"
  | "nw"
  | "s"
  | "se"
  | "sw"
  | "w";

export interface PixelSize {
  width: number;
  height: number;
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

export function clampPoint(p: FractionPoint): FractionPoint {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}

/** The rect between two points, clamped to the image. */
export function rectBetween(a: FractionPoint, b: FractionPoint): FractionRect {
  const p = clampPoint(a);
  const q = clampPoint(b);

  return {
    x: Math.min(p.x, q.x),
    y: Math.min(p.y, q.y),
    width: Math.abs(p.x - q.x),
    height: Math.abs(p.y - q.y),
  };
}

/** Whether a drag of `rect` in an image of `size` pixels is too small to keep. */
export function isSlip(
  rect: FractionRect,
  size: PixelSize,
  min: number,
): boolean {
  return (
    Math.abs(rect.width) * size.width < min &&
    Math.abs(rect.height) * size.height < min
  );
}

/** Whether a box or redaction is too thin on either side to keep. */
export function isThin(
  rect: FractionRect,
  size: PixelSize,
  min: number,
): boolean {
  return rect.width * size.width < min || rect.height * size.height < min;
}

/** A stroke whose points all sit within `min` pixels of where it started. */
export function isStrokeSlip(
  points: FractionPoint[],
  size: PixelSize,
  min: number,
): boolean {
  const [first] = points;
  if (!first) {
    return true;
  }

  return points.every(
    (p) =>
      Math.abs(p.x - first.x) * size.width < min &&
      Math.abs(p.y - first.y) * size.height < min,
  );
}

/** Width over height in pixels, or null for a free frame. */
export function aspectRatio(
  aspect: CropAspect,
  size: PixelSize,
): number | null {
  switch (aspect) {
    case "free":
      return null;
    case "original":
      return size.width / size.height;
    case "1:1":
      return 1;
    case "16:9":
      return 16 / 9;
    case "4:3":
      return 4 / 3;
  }
}

/** The largest frame of `aspect` that fits in `within`, centred on it. */
export function fitAspect(
  within: FractionRect,
  aspect: CropAspect,
  size: PixelSize,
): FractionRect {
  const ratio = aspectRatio(aspect, size);
  if (ratio === null) {
    return within;
  }
  const w = within.width * size.width;
  const h = within.height * size.height;
  const width = Math.min(w, h * ratio);
  const height = width / ratio;

  return {
    x: within.x + (within.width - width / size.width) / 2,
    y: within.y + (within.height - height / size.height) / 2,
    width: width / size.width,
    height: height / size.height,
  };
}

/**
 * The frame after dragging `handle` by `delta` (fractions) from `start`, kept
 * inside the image and to `aspect`. Too small a frame keeps `start`.
 */
export function dragCrop(
  start: FractionRect,
  handle: CropHandle,
  delta: FractionPoint,
  aspect: CropAspect,
  size: PixelSize,
): FractionRect {
  if (handle === "move") {
    return {
      ...start,
      x: Math.min(Math.max(start.x + delta.x, 0), 1 - start.width),
      y: Math.min(Math.max(start.y + delta.y, 0), 1 - start.height),
    };
  }
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (handle.includes("w")) {
    left = clamp01(left + delta.x);
  }
  if (handle.includes("e")) {
    right = clamp01(right + delta.x);
  }
  if (handle.includes("n")) {
    top = clamp01(top + delta.y);
  }
  if (handle.includes("s")) {
    bottom = clamp01(bottom + delta.y);
  }
  if (right <= left || bottom <= top) {
    return start;
  }
  let next: FractionRect = {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
  const ratio = aspectRatio(aspect, size);
  if (ratio !== null) {
    next = lockAspect(next, handle, ratio, size);
  }
  if (
    next.width * size.width < MIN_CROP_PX ||
    next.height * size.height < MIN_CROP_PX
  ) {
    return start;
  }

  return next;
}

/** Keeps `rect` at `ratio`, anchored on the side or corner opposite `handle`, inside the image. */
function lockAspect(
  rect: FractionRect,
  handle: CropHandle,
  ratio: number,
  size: PixelSize,
): FractionRect {
  let w = rect.width * size.width;
  let h = rect.height * size.height;
  // An edge drives its own axis; a corner follows the larger change.
  if (
    handle === "n" ||
    handle === "s" ||
    (handle.length === 2 && h * ratio > w)
  ) {
    w = h * ratio;
  } else {
    h = w / ratio;
  }
  // -1: the frame grows towards 0 from its far side; 1: away from its near side; 0: both ways.
  const sideX = side(handle, "w", "e");
  const sideY = side(handle, "n", "s");
  const anchorX = anchorOf(rect.x, rect.width, sideX);
  const anchorY = anchorOf(rect.y, rect.height, sideY);
  const scale = Math.min(
    1,
    (roomOf(anchorX, sideX) * size.width) / w,
    (roomOf(anchorY, sideY) * size.height) / h,
  );
  w = (w * scale) / size.width;
  h = (h * scale) / size.height;
  const x = anchorX - (w * (1 - sideX)) / 2;
  const y = anchorY - (h * (1 - sideY)) / 2;

  return { x, y, width: w, height: h };
}

function side(handle: CropHandle, back: string, forward: string): -1 | 0 | 1 {
  if (handle.includes(back)) {
    return -1;
  }

  return handle.includes(forward) ? 1 : 0;
}

/** Where the frame is pinned on one axis. */
function anchorOf(start: number, length: number, s: -1 | 0 | 1): number {
  return start + (length * (1 - s)) / 2;
}

/** The room the frame has from its anchor on one axis. */
function roomOf(anchor: number, s: -1 | 0 | 1): number {
  if (s === -1) {
    return anchor;
  }

  return s === 1 ? 1 - anchor : 2 * Math.min(anchor, 1 - anchor);
}
