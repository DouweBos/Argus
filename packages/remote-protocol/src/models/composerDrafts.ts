import { z } from "zod";

/**
 * An agent's unsent composer message, kept on the host so it follows the user
 * between devices (spec/composites/shared-drafts.md). Not the reply an agent is
 * still writing: that is `agent.draft`.
 */

/** A rect in fractions (0…1, top-left) of the rotated, uncropped image. */
export const ComposerDraftRect = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type ComposerDraftRect = z.infer<typeof ComposerDraftRect>;

export const ComposerDraftPoint = z.object({ x: z.number(), y: z.number() });
export type ComposerDraftPoint = z.infer<typeof ComposerDraftPoint>;

/** A numbered pin, box or arrow; an arrow's tail is `x, y`, its head `x + width, y + height`. */
export const ComposerDraftMark = z.object({
  id: z.string(),
  kind: z.enum(["arrow", "box", "pin"]),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  note: z.string(),
});
export type ComposerDraftMark = z.infer<typeof ComposerDraftMark>;

export const ComposerDraftStroke = z.object({
  id: z.string(),
  points: z.array(ComposerDraftPoint),
});
export type ComposerDraftStroke = z.infer<typeof ComposerDraftStroke>;

/** One image's edits (spec/components/image-editor.md, Data), as every client reads them. */
export const ComposerDraftImageEdits = z.object({
  /** Counter-clockwise: 0, 90, 180 or 270. */
  rotation: z.number().int(),
  crop: ComposerDraftRect.nullable(),
  marks: z.array(ComposerDraftMark),
  strokes: z.array(ComposerDraftStroke),
  redactions: z.array(ComposerDraftRect),
});
export type ComposerDraftImageEdits = z.infer<typeof ComposerDraftImageEdits>;

export const ComposerDraftImage = z.object({
  /** Lower-case UUID, chosen by the client that attached it. */
  id: z.string(),
  data: z.string(),
  media_type: z.string(),
  edits: ComposerDraftImageEdits.nullish(),
  /** What a captured frame came from, as its notes name it; null for a plain image. */
  source: z.string().nullish(),
});
export type ComposerDraftImage = z.infer<typeof ComposerDraftImage>;

/** An element picked in the browser or the device inspector. */
export const ComposerDraftElement = z.object({
  id: z.string(),
  source: z.enum(["browser", "device"]),
  title: z.string(),
  context: z.string(),
  crop: z.object({ data: z.string(), media_type: z.string() }).nullish(),
  note: z.string().nullish(),
});
export type ComposerDraftElement = z.infer<typeof ComposerDraftElement>;

export const ComposerDraft = z.object({
  agent_id: z.string(),
  text: z.string(),
  /** Goes up by one on every text write; 0 for a draft never typed in. */
  text_rev: z.number().int().nonnegative(),
  /** Epoch ms of the last change; 0 for no draft. */
  updated_at: z.number(),
  images: z.array(ComposerDraftImage),
  picked_elements: z.array(ComposerDraftElement),
});
export type ComposerDraft = z.infer<typeof ComposerDraft>;

/** The app writing to a draft, for the hand-off telemetry only. */
export const ComposerDraftClient = z.enum([
  "android",
  "ios",
  "ipad",
  "linux",
  "mac",
  "web",
  "windows",
]);
export type ComposerDraftClient = z.infer<typeof ComposerDraftClient>;

/**
 * One change to a draft, as `agent.composer_draft` carries it: only what
 * changed, so typing never resends the images. `kind` says which fields are set.
 */
export const ComposerDraftChange = z.object({
  agent_id: z.string(),
  kind: z.enum([
    "cleared",
    "elements",
    "image_edits",
    "images_added",
    "image_removed",
    "text",
  ]),
  /** The writer's `origin`, so it can skip its own echo. */
  origin: z.string().nullish(),
  updated_at: z.number(),
  /** `text`. */
  text: z.string().nullish(),
  text_rev: z.number().int().nonnegative().nullish(),
  /** `images_added`: the new images, in order. */
  images: z.array(ComposerDraftImage).nullish(),
  /** `image_removed`, `image_edits`. */
  image_id: z.string().nullish(),
  /** `image_edits`: null clears them. */
  edits: ComposerDraftImageEdits.nullish(),
  /** `elements`: the whole list. */
  picked_elements: z.array(ComposerDraftElement).nullish(),
});
export type ComposerDraftChange = z.infer<typeof ComposerDraftChange>;
