/**
 * The web's composer images and edits to and from an agent's shared draft
 * (spec/composites/shared-drafts.md). Pure, so a round trip can be tested.
 */

import {
  type FractionPoint,
  hasImageEdits,
  type ImageEdits,
  type ImageRotation,
} from "@argus/client-core";
import type {
  ComposerDraftImage,
  ComposerDraftImageEdits,
} from "@argus/remote-protocol";
import type { PendingImage } from "./images";

/** A composer image as the shared draft knows it. */
export interface DraftImage extends PendingImage {
  /** What a captured frame came from; null for a plain image. */
  source?: string | null;
  /** The wire id of each of `edits.strokes`, in order. */
  strokeIds?: string[];
}

const samePoints = (a: FractionPoint[], b: FractionPoint[]): boolean =>
  a.length === b.length &&
  a.every((p, i) => p.x === b[i]!.x && p.y === b[i]!.y);

/**
 * Ids for `strokes`: a stroke drawn before keeps its id (matched by its
 * points), so another client sees the same stroke; a new one gets a fresh id.
 */
export function assignStrokeIds(
  strokes: FractionPoint[][],
  prior?: { strokes: FractionPoint[][]; ids: string[] },
): string[] {
  const used = new Set<number>();

  return strokes.map((points) => {
    const match = prior?.strokes.findIndex(
      (p, i) =>
        !used.has(i) && prior.ids[i] !== undefined && samePoints(p, points),
    );
    if (prior && match !== undefined && match >= 0) {
      used.add(match);

      return prior.ids[match]!;
    }

    return crypto.randomUUID();
  });
}

export function toWireEdits(
  edits: ImageEdits,
  strokeIds: string[] = [],
): ComposerDraftImageEdits {
  return {
    rotation: edits.rotation,
    crop: edits.crop ? { ...edits.crop } : null,
    marks: edits.marks.map((m) => ({ ...m })),
    strokes: edits.strokes.map((points, i) => ({
      id: strokeIds[i] ?? crypto.randomUUID(),
      points: points.map((p) => ({ x: p.x, y: p.y })),
    })),
    redactions: edits.redactions.map((r) => ({ ...r })),
  };
}

const ROTATIONS: readonly number[] = [0, 90, 180, 270];

export function fromWireEdits(wire: ComposerDraftImageEdits): {
  edits: ImageEdits;
  strokeIds: string[];
} {
  return {
    edits: {
      rotation: (ROTATIONS.includes(wire.rotation)
        ? wire.rotation
        : 0) as ImageRotation,
      crop: wire.crop ? { ...wire.crop } : null,
      marks: wire.marks.map((m) => ({ ...m })),
      strokes: wire.strokes.map((s) =>
        s.points.map((p) => ({ x: p.x, y: p.y })),
      ),
      redactions: wire.redactions.map((r) => ({ ...r })),
    },
    strokeIds: wire.strokes.map((s) => s.id),
  };
}

/** The image's wire edits, or null for none. */
export function draftImageWireEdits(
  image: DraftImage,
): ComposerDraftImageEdits | null {
  return image.edits && hasImageEdits(image.edits)
    ? toWireEdits(image.edits, image.strokeIds)
    : null;
}

/** What goes to the host: the original bytes and the edits, never the flattened copy. */
export function toWireImage(image: DraftImage): ComposerDraftImage {
  return {
    id: image.id,
    data: image.attachment.data,
    media_type: image.attachment.media_type,
    edits: draftImageWireEdits(image),
    source: image.source ?? null,
  };
}

/** Same edits, whatever their stroke ids. */
export function sameEdits(
  a: ImageEdits | undefined,
  b: ImageEdits | undefined,
): boolean {
  const rect = (r: { x: number; y: number; width: number; height: number }) => [
    r.x,
    r.y,
    r.width,
    r.height,
  ];
  // Key order differs between the editor and the wire, so compare by value.
  const norm = (e: ImageEdits | undefined) =>
    e && hasImageEdits(e)
      ? JSON.stringify([
          e.rotation,
          e.crop ? rect(e.crop) : null,
          e.marks.map((m) => [m.id, m.kind, m.note, ...rect(m)]),
          e.strokes.map((s) => s.map((p) => [p.x, p.y])),
          e.redactions.map(rect),
        ])
      : null;

  return norm(a) === norm(b);
}

/**
 * An image another client attached. `existing` (this device's copy of the
 * same id) keeps its preview and flattened bytes while its edits still match.
 */
export function fromWireImage(
  wire: ComposerDraftImage,
  existing?: DraftImage,
): DraftImage {
  const parsed = wire.edits ? fromWireEdits(wire.edits) : null;
  const edits =
    parsed && hasImageEdits(parsed.edits) ? parsed.edits : undefined;
  if (existing && sameEdits(existing.edits, edits)) {
    return parsed ? { ...existing, strokeIds: parsed.strokeIds } : existing;
  }

  return {
    id: wire.id,
    name: existing?.name ?? "image",
    previewUrl:
      existing?.previewUrl ?? `data:${wire.media_type};base64,${wire.data}`,
    attachment: existing?.attachment ?? {
      data: wire.data,
      media_type: wire.media_type,
    },
    ...(edits ? { edits, strokeIds: parsed?.strokeIds } : {}),
    source: wire.source ?? null,
  };
}
