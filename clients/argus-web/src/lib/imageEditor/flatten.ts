/**
 * Bakes an image's edits into the bytes that are sent: rotate, redact, crop,
 * then strokes and marks on top, at full resolution. Only the result leaves
 * the browser, so redacted pixels never do.
 */

import {
  arrowHeadPoints,
  finishImageEdits,
  type FractionPoint,
  type ImageEdits,
  markMetrics,
  rotatedSize,
} from "@argus/client-core";
import { IMAGE_MARK_PALETTE } from "@argus/peacock";
import type { RemoteImageAttachment } from "../protocol";

export interface PixelSize {
  width: number;
  height: number;
}

export type PaintContext = Pick<
  CanvasRenderingContext2D,
  | "arc"
  | "beginPath"
  | "closePath"
  | "drawImage"
  | "fill"
  | "fillRect"
  | "fillStyle"
  | "fillText"
  | "font"
  | "lineCap"
  | "lineJoin"
  | "lineTo"
  | "lineWidth"
  | "moveTo"
  | "restore"
  | "rotate"
  | "save"
  | "stroke"
  | "strokeRect"
  | "strokeStyle"
  | "textAlign"
  | "textBaseline"
  | "translate"
>;

/** The crop in pixels of the rotated image. */
export function cropPixels(natural: PixelSize, edits: ImageEdits) {
  const r = rotatedSize(natural.width, natural.height, edits.rotation);
  const c = edits.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const x = Math.round(c.x * r.width);
  const y = Math.round(c.y * r.height);

  return {
    rotated: r,
    x,
    y,
    width: Math.max(1, Math.min(Math.round(c.width * r.width), r.width - x)),
    height: Math.max(1, Math.min(Math.round(c.height * r.height), r.height - y)),
  };
}

/** Paints `image` with `edits` onto a context the size of `cropPixels`. */
export function paintEdits(
  ctx: PaintContext,
  image: CanvasImageSource,
  natural: PixelSize,
  input: ImageEdits,
): void {
  const edits = finishImageEdits(input);
  const crop = cropPixels(natural, edits);
  const { width: RW, height: RH } = crop.rotated;
  const at = (p: FractionPoint) => ({ x: p.x * RW, y: p.y * RH });

  ctx.save();
  // Everything below is in the rotated image's pixels; the crop is the offset.
  ctx.translate(-crop.x, -crop.y);

  ctx.save();
  if (edits.rotation === 90) {
    ctx.translate(0, RH);
    ctx.rotate(-Math.PI / 2);
  } else if (edits.rotation === 180) {
    ctx.translate(RW, RH);
    ctx.rotate(Math.PI);
  } else if (edits.rotation === 270) {
    ctx.translate(RW, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(image, 0, 0, natural.width, natural.height);
  ctx.restore();

  ctx.fillStyle = IMAGE_MARK_PALETTE.redaction;
  for (const r of edits.redactions) {
    ctx.fillRect(r.x * RW, r.y * RH, r.width * RW, r.height * RH);
  }

  const metrics = markMetrics(crop.width, crop.height);
  ctx.strokeStyle = IMAGE_MARK_PALETTE.mark;
  ctx.fillStyle = IMAGE_MARK_PALETTE.mark;
  ctx.lineWidth = metrics.line;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of edits.strokes) {
    ctx.beginPath();
    stroke.map(at).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
  }
  for (const m of edits.marks) {
    if (m.kind === "box") {
      const inset = metrics.line / 2;
      ctx.strokeRect(
        m.x * RW + inset,
        m.y * RH + inset,
        m.width * RW - metrics.line,
        m.height * RH - metrics.line,
      );
    } else if (m.kind === "arrow") {
      const tail = at(m);
      const head = at({ x: m.x + m.width, y: m.y + m.height });
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(head.x, head.y);
      ctx.stroke();
      const [a, b, c] = arrowHeadPoints(tail, head, metrics.radius);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  edits.marks.forEach((m, i) => paintBadge(ctx, i + 1, at(m), metrics.radius));
  ctx.restore();
}

function paintBadge(ctx: PaintContext, n: number, c: FractionPoint, radius: number) {
  ctx.beginPath();
  ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = IMAGE_MARK_PALETTE.mark;
  ctx.fill();
  ctx.strokeStyle = IMAGE_MARK_PALETTE.on;
  ctx.lineWidth = Math.max(1.5, radius * 0.14);
  ctx.stroke();
  ctx.fillStyle = IMAGE_MARK_PALETTE.on;
  ctx.font = `700 ${radius * 1.1}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), c.x, c.y);
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = url;
  });
}

/** A JPEG stays a JPEG, so a photo stays small; anything else becomes a PNG. */
export function flattenedType(mediaType: string): "image/jpeg" | "image/png" {
  return mediaType === "image/jpeg" ? "image/jpeg" : "image/png";
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

/** Draws `url` rotated by `edits` only, for the editor's canvas. */
export async function renderRotated(
  image: HTMLImageElement,
  rotation: ImageEdits["rotation"],
): Promise<string> {
  const natural = { width: image.naturalWidth, height: image.naturalHeight };
  const blob = await renderToBlob(image, natural, { rotation, crop: null, marks: [], strokes: [], redactions: [] }, "image/png");

  return URL.createObjectURL(blob);
}

function renderToBlob(
  image: HTMLImageElement,
  natural: PixelSize,
  edits: ImageEdits,
  type: string,
): Promise<Blob> {
  const size = cropPixels(natural, edits);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return Promise.reject(new Error("no 2d context"));
  }
  paintEdits(ctx, image, natural, edits);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), type, 0.9),
  );
}

/** The attachment to send for an edited image, and a preview URL of it for the thumbnail. */
export async function flattenImage(
  originalUrl: string,
  mediaType: string,
  edits: ImageEdits,
): Promise<{ attachment: RemoteImageAttachment; previewUrl: string }> {
  const image = await loadImage(originalUrl);
  const natural = { width: image.naturalWidth, height: image.naturalHeight };
  const type = flattenedType(mediaType);
  const blob = await renderToBlob(image, natural, edits, type);

  return {
    attachment: { data: await blobToBase64(blob), media_type: type },
    previewUrl: URL.createObjectURL(blob),
  };
}
