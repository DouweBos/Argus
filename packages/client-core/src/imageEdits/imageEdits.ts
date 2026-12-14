/**
 * One attached image's edits (spec/components/image-editor.md, Data): every
 * coordinate is a fraction (0…1, top-left) of the rotated, uncropped image,
 * so the crop can change without moving anything.
 */

export type ImageMarkKind = "arrow" | "box" | "pin";

export interface FractionPoint {
  x: number;
  y: number;
}

export interface FractionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A numbered pin, box or arrow; an arrow's tail is `x, y`, its head `x + width, y + height`. */
export interface ImageMark extends FractionRect {
  id: string;
  kind: ImageMarkKind;
  note: string;
}

/** Counter-clockwise degrees. */
export type ImageRotation = 0 | 90 | 180 | 270;

export interface ImageEdits {
  rotation: ImageRotation;
  crop: FractionRect | null;
  marks: ImageMark[];
  strokes: FractionPoint[][];
  redactions: FractionRect[];
}

export const EMPTY_IMAGE_EDITS: ImageEdits = {
  rotation: 0,
  crop: null,
  marks: [],
  strokes: [],
  redactions: [],
};

export const MARK_KIND_LABEL: Record<ImageMarkKind, string> = {
  pin: "Pin",
  box: "Box",
  arrow: "Arrow",
};

/** Below this many pixels a drag is a slip, not a box, arrow, stroke or redaction. */
export const MIN_DRAG_PX = 6;
/** A crop smaller than this on a side snaps back. */
export const MIN_CROP_PX = 16;

export function hasImageEdits(e: ImageEdits): boolean {
  return (
    e.rotation !== 0 ||
    e.crop !== null ||
    e.marks.length > 0 ||
    e.strokes.length > 0 ||
    e.redactions.length > 0
  );
}

/** The image's size once rotated. */
export function rotatedSize(
  width: number,
  height: number,
  rotation: ImageRotation,
): { width: number; height: number } {
  return rotation === 90 || rotation === 270
    ? { width: height, height: width }
    : { width, height };
}

const turnPoint = (p: FractionPoint): FractionPoint => ({ x: p.y, y: 1 - p.x });

function turnRect<R extends FractionRect>(r: R): R {
  return {
    ...r,
    x: r.y,
    y: 1 - (r.x + r.width),
    width: r.height,
    height: r.width,
  };
}

function turnMark(m: ImageMark): ImageMark {
  if (m.kind === "arrow") {
    return { ...m, x: m.y, y: 1 - m.x, width: m.height, height: -m.width };
  }

  return m.kind === "pin" ? { ...m, ...turnPoint(m) } : turnRect(m);
}

/** Rotates 90° counter-clockwise, remapping the crop and everything drawn. */
export function rotateLeft(e: ImageEdits): ImageEdits {
  return {
    rotation: ((e.rotation + 90) % 360) as ImageRotation,
    crop: e.crop ? turnRect(e.crop) : null,
    marks: e.marks.map(turnMark),
    strokes: e.strokes.map((s) => s.map(turnPoint)),
    redactions: e.redactions.map(turnRect),
  };
}

const WHOLE: FractionRect = { x: 0, y: 0, width: 1, height: 1 };

export function cropOrWhole(e: ImageEdits): FractionRect {
  return e.crop ?? WHOLE;
}

const EPSILON = 1e-9;

function contains(r: FractionRect, p: FractionPoint): boolean {
  return (
    p.x >= r.x - EPSILON &&
    p.x <= r.x + r.width + EPSILON &&
    p.y >= r.y - EPSILON &&
    p.y <= r.y + r.height + EPSILON
  );
}

/** A mark whose badge would fall outside the crop; it's dropped on Done. */
export function isMarkOutsideCrop(
  m: ImageMark,
  crop: FractionRect | null,
): boolean {
  return crop !== null && !contains(crop, m);
}

export function marksOutsideCrop(e: ImageEdits): number {
  return e.marks.filter((m) => isMarkOutsideCrop(m, e.crop)).length;
}

/** What Done keeps: the edits without the marks the crop cut off, and no crop of the whole image. */
export function finishImageEdits(e: ImageEdits): ImageEdits {
  const whole =
    e.crop !== null &&
    e.crop.x <= EPSILON &&
    e.crop.y <= EPSILON &&
    e.crop.width >= 1 - EPSILON &&
    e.crop.height >= 1 - EPSILON;

  return {
    ...e,
    crop: whole ? null : e.crop,
    marks: e.marks.filter((m) => !isMarkOutsideCrop(m, e.crop)),
  };
}

/**
 * The numbered list that goes out after the message, byte-identical to the
 * Mac's; `index` is the image's place among the attachments (1-based). Null
 * when the image has no numbered marks.
 */
export function imageNotesText(
  marks: readonly ImageMark[],
  index: number,
): string | null {
  if (marks.length === 0) {
    return null;
  }
  const lines = marks.map((m, i) => {
    const note = m.note.trim();
    const kind = MARK_KIND_LABEL[m.kind];

    return note ? `${i + 1}. ${kind}: ${note}` : `${i + 1}. ${kind}`;
  });

  return [
    `[Annotated image ${index}: the numbers below are drawn on it]`,
    ...lines,
  ].join("\n");
}

/**
 * The text a send carries for its images: `typed` followed by each annotated
 * image's notes, as the Mac joins them.
 */
export function withImageNotes(
  typed: string,
  images: readonly { edits?: ImageEdits | null }[],
): string {
  const notes = images
    .map((img, i) =>
      img.edits ? imageNotesText(img.edits.marks, i + 1) : null,
    )
    .filter((n): n is string => n !== null);
  if (notes.length === 0) {
    return typed;
  }

  return [typed || "(see the annotated image)", ...notes].join("\n\n");
}

/** Sizes that scale with the sent image's shorter side, as the Mac draws them. */
export function markMetrics(
  width: number,
  height: number,
): { radius: number; line: number } {
  const side = Math.min(width, height);

  return {
    radius: Math.max(10, side * 0.022),
    line: Math.max(2, side * 0.004),
  };
}

/** The arrowhead's three corners at `head`, pointing away from `tail`, in the same units. */
export function arrowHeadPoints(
  tail: FractionPoint,
  head: FractionPoint,
  radius: number,
): [FractionPoint, FractionPoint, FractionPoint] {
  const angle = Math.atan2(head.y - tail.y, head.x - tail.x);
  const length = radius * 1.3;
  const spread = Math.PI / 7;
  const corner = (a: number): FractionPoint => ({
    x: head.x - length * Math.cos(a),
    y: head.y - length * Math.sin(a),
  });

  return [head, corner(angle - spread), corner(angle + spread)];
}
