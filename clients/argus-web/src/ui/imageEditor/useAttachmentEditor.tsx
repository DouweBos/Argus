/** Opens the image editor from a composer's attachment strip and keeps each image's edits. */

import { hasImageEdits, type ImageEdits } from "@argus/client-core";
import type { ImageAttachmentStripProps } from "@argus/peacock";
import { type Dispatch, type SetStateAction, useState } from "react";
import { flattenImage } from "../../lib/imageEditor/flatten";
import { type PendingImage, revokePendingImage } from "../../lib/images";
import { capture } from "../../telemetry/telemetry";
import { ImageEditorDialog } from "./ImageEditorDialog";

function report(outcome: "cancelled" | "done", e: ImageEdits | undefined) {
  capture("web_image_edited", {
    outcome,
    rotated: (e?.rotation ?? 0) !== 0,
    cropped: Boolean(e?.crop),
    mark_count: e?.marks.length ?? 0,
    drawn: (e?.strokes.length ?? 0) > 0,
    redacted: (e?.redactions.length ?? 0) > 0,
  });
}

/** The image with `edits` baked into what's sent; no edits sends the original again. */
async function withEdits(image: PendingImage, edits: ImageEdits): Promise<PendingImage> {
  if (!hasImageEdits(edits)) {
    return { ...image, edits: undefined, edited: undefined };
  }
  const edited = await flattenImage(image.previewUrl, image.attachment.media_type, edits);

  return { ...image, edits, edited };
}

export function useAttachmentEditor(
  images: PendingImage[],
  setImages: Dispatch<SetStateAction<PendingImage[]>>,
): {
  strip: Pick<ImageAttachmentStripProps, "items" | "menuItems" | "onPreview" | "onRemove" | "previewLabel">;
  dialog: React.ReactNode;
} {
  const [editing, setEditing] = useState<PendingImage | null>(null);

  const done = async (image: PendingImage, edits: ImageEdits) => {
    const next = await withEdits(image, edits);
    report("done", edits);
    setImages((prev) => {
      if (!prev.includes(image)) {
        return prev;
      }
      if (image.edited) {
        URL.revokeObjectURL(image.edited.previewUrl);
      }

      return prev.map((p) => (p === image ? next : p));
    });
    setEditing(null);
  };

  const open = (i: number) => setEditing(images[i] ?? null);

  return {
    strip: {
      items: images.map((p) => ({
        name: p.name,
        previewUrl: p.edited?.previewUrl ?? p.previewUrl,
        markCount: p.edits?.marks.length,
      })),
      previewLabel: "Edit Image",
      onPreview: open,
      menuItems: (i) => [{ label: "Edit Image", onClick: () => open(i) }],
      onRemove: (i) =>
        setImages((prev) => {
          const removed = prev[i];
          if (removed) {
            revokePendingImage(removed);
          }

          return prev.filter((_, idx) => idx !== i);
        }),
    },
    dialog: editing ? (
      <ImageEditorDialog
        edits={editing.edits}
        url={editing.previewUrl}
        onCancel={() => {
          report("cancelled", undefined);
          setEditing(null);
        }}
        onDone={(edits) => done(editing, edits)}
      />
    ) : null,
  };
}
