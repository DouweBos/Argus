import {
  type CropHandle,
  type FractionPoint,
  type FractionRect,
  type ImageEdits,
  arrowHeadPoints,
  markMetrics,
} from "@argus/client-core";
import { type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import styles from "./ImageEditorCanvas.module.css";

export type ImageEditorTool =
  | "arrow"
  | "box"
  | "crop"
  | "draw"
  | "pin"
  | "redact";

/** What a drag in progress looks like before it's let go. */
export type ImageEditorDraft =
  | { kind: "arrow"; tail: FractionPoint; head: FractionPoint }
  | { kind: "box" | "redact"; rect: FractionRect }
  | { kind: "stroke"; points: FractionPoint[] };

/**
 * The colours the editor draws into a sent image, for a `<canvas>` that can't
 * read CSS variables. Kept equal to `--image-mark`, `--image-mark-on` and
 * `--image-redaction` in tokens.css.
 */
export const IMAGE_MARK_PALETTE = {
  mark: "#ff2d55",
  on: "#ffffff",
  redaction: "#000000",
} as const;

export interface ImageEditorCanvasProps {
  /** The image, already rotated. */
  src: string;
  /** The rotated image's size in pixels. */
  imageWidth: number;
  imageHeight: number;
  edits: Pick<ImageEdits, "crop" | "marks" | "redactions" | "strokes">;
  tool: ImageEditorTool;
  draft?: ImageEditorDraft | null;
  focusedMarkId?: string | null;
  /**
   * `handle` is the crop handle under the pointer (`move` inside the frame), in
   * the crop tool; `stage` the whole image's size on screen, in CSS pixels.
   */
  onPointerDown?: (
    point: FractionPoint,
    handle: CropHandle | null,
    stage: StageSize,
  ) => void;
  onPointerMove?: (point: FractionPoint, stage: StageSize) => void;
  onPointerUp?: (point: FractionPoint, stage: StageSize) => void;
  className?: string;
}

export interface StageSize {
  width: number;
  height: number;
}

const WHOLE: FractionRect = { x: 0, y: 0, width: 1, height: 1 };
const HANDLES: CropHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * The image editor's canvas: the image scaled to fit (never up), with its
 * marks, strokes and redactions drawn as they'll be sent. The crop tool shows
 * the whole image under a crop frame; every other tool shows only the crop.
 * Pointer positions come back as fractions of the rotated, uncropped image.
 */
export function ImageEditorCanvas({
  src,
  imageWidth: W,
  imageHeight: H,
  edits,
  tool,
  draft,
  focusedMarkId,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  className,
}: ImageEditorCanvasProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const dragging = useRef(false);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) {
      return;
    }
    const measure = () =>
      setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  const cropping = tool === "crop";
  const crop = edits.crop ?? WHOLE;
  const region = cropping ? WHOLE : crop;
  const regionW = region.width * W;
  const regionH = region.height * H;
  const scale =
    regionW > 0 && regionH > 0 && box.width > 0 && box.height > 0
      ? Math.min(box.width / regionW, box.height / regionH, 1)
      : 0;
  const metrics = markMetrics(crop.width * W, crop.height * H);
  // Screen-constant sizes, in image pixels.
  const px = scale > 0 ? 1 / scale : 1;

  const stage: StageSize = { width: W * scale, height: H * scale };
  const toPoint = (e: PointerEvent): FractionPoint => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) {
      return { x: 0, y: 0 };
    }

    return {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    };
  };

  const handleAt = (e: PointerEvent, p: FractionPoint): CropHandle | null => {
    if (!cropping) {
      return null;
    }
    const hit = (e.target as Element).closest?.("[data-handle]");
    const named = hit?.getAttribute("data-handle") as
      | CropHandle
      | null
      | undefined;
    if (named) {
      return named;
    }
    const inside =
      p.x >= crop.x &&
      p.x <= crop.x + crop.width &&
      p.y >= crop.y &&
      p.y <= crop.y + crop.height;

    return inside ? "move" : null;
  };

  const pt = (p: FractionPoint) => ({ x: p.x * W, y: p.y * H });
  const rect = (r: FractionRect) => ({
    x: r.x * W,
    y: r.y * H,
    width: r.width * W,
    height: r.height * H,
  });
  const polyline = (points: FractionPoint[]) =>
    points.map((p) => `${p.x * W},${p.y * H}`).join(" ");

  const arrow = (tail: FractionPoint, head: FractionPoint, key?: string) => {
    const t = pt(tail);
    const h = pt(head);
    const corners = arrowHeadPoints(t, h, metrics.radius);

    return (
      <g key={key}>
        <line
          className={styles.stroke}
          strokeWidth={metrics.line}
          x1={t.x}
          x2={h.x}
          y1={t.y}
          y2={h.y}
        />
        <polygon
          className={styles.fill}
          points={corners.map((c) => `${c.x},${c.y}`).join(" ")}
        />
      </g>
    );
  };

  const c = rect(crop);
  const handleSize = 10 * px;
  const handleCenters: Record<CropHandle, FractionPoint> = {
    nw: { x: c.x, y: c.y },
    n: { x: c.x + c.width / 2, y: c.y },
    ne: { x: c.x + c.width, y: c.y },
    e: { x: c.x + c.width, y: c.y + c.height / 2 },
    se: { x: c.x + c.width, y: c.y + c.height },
    s: { x: c.x + c.width / 2, y: c.y + c.height },
    sw: { x: c.x, y: c.y + c.height },
    w: { x: c.x, y: c.y + c.height / 2 },
    move: { x: 0, y: 0 },
  };

  return (
    <div
      ref={boxRef}
      className={[styles.box, className].filter(Boolean).join(" ")}
    >
      <div
        className={[
          styles.viewport,
          cropping ? styles.cropping : styles.drawing,
        ]
          .filter(Boolean)
          .join(" ")}
        style={{ width: regionW * scale, height: regionH * scale }}
        onPointerDown={(e) => {
          if (e.button !== 0) {
            return;
          }
          // Keeps focus where the editor puts it, e.g. a new mark's note.
          e.preventDefault();
          const p = toPoint(e);
          dragging.current = true;
          if (e.currentTarget.setPointerCapture && e.isPrimary) {
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // A pointer the browser no longer tracks; the drag still works inside the canvas.
            }
          }
          onPointerDown?.(p, handleAt(e, p), stage);
        }}
        onPointerMove={(e) => {
          if (dragging.current) {
            onPointerMove?.(toPoint(e), stage);
          }
        }}
        onPointerUp={(e) => {
          if (!dragging.current) {
            return;
          }
          dragging.current = false;
          onPointerUp?.(toPoint(e), stage);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <div
          ref={stageRef}
          className={styles.stage}
          style={{
            width: W * scale,
            height: H * scale,
            left: -region.x * W * scale,
            top: -region.y * H * scale,
          }}
        >
          <img alt="" className={styles.image} draggable={false} src={src} />
          <svg
            aria-hidden="true"
            className={styles.overlay}
            preserveAspectRatio="none"
            viewBox={`0 0 ${W} ${H}`}
          >
            <g className={cropping ? styles.dimmed : undefined}>
              {edits.redactions.map((r, i) => (
                <rect key={`r${i}`} className={styles.redaction} {...rect(r)} />
              ))}
              {edits.strokes.map((s, i) => (
                <polyline
                  key={`s${i}`}
                  className={styles.stroke}
                  points={polyline(s)}
                  strokeWidth={metrics.line}
                />
              ))}
              {edits.marks.map((m) => {
                if (m.kind === "box") {
                  const b = rect(m);
                  const inset = metrics.line / 2;

                  return (
                    <rect
                      key={m.id}
                      className={styles.stroke}
                      height={Math.max(b.height - metrics.line, 0)}
                      strokeWidth={metrics.line}
                      width={Math.max(b.width - metrics.line, 0)}
                      x={b.x + inset}
                      y={b.y + inset}
                    />
                  );
                }
                if (m.kind === "arrow") {
                  return arrow(
                    m,
                    { x: m.x + m.width, y: m.y + m.height },
                    m.id,
                  );
                }

                return null;
              })}
              {edits.marks.map((m, i) => {
                const at = pt(m);
                const r =
                  m.id === focusedMarkId
                    ? metrics.radius * 1.25
                    : metrics.radius;

                return (
                  <g key={`b${m.id}`}>
                    <circle
                      className={styles.badge}
                      cx={at.x}
                      cy={at.y}
                      r={r}
                      strokeWidth={Math.max(1.5, r * 0.14)}
                    />
                    <text
                      className={styles.badgeText}
                      fontSize={r * 1.1}
                      x={at.x}
                      y={at.y}
                    >
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </g>
            {draft?.kind === "box" && (
              <rect
                className={styles.draftBox}
                strokeWidth={metrics.line}
                {...rect(draft.rect)}
              />
            )}
            {draft?.kind === "redact" && (
              <rect className={styles.redaction} {...rect(draft.rect)} />
            )}
            {draft?.kind === "arrow" && arrow(draft.tail, draft.head)}
            {draft?.kind === "stroke" && (
              <polyline
                className={styles.stroke}
                points={polyline(draft.points)}
                strokeWidth={metrics.line}
              />
            )}
            {cropping && (
              <g>
                <path
                  className={styles.cropShade}
                  d={`M0 0H${W}V${H}H0Z M${c.x} ${c.y}V${c.y + c.height}H${c.x + c.width}V${c.y}Z`}
                  fillRule="evenodd"
                />
                <rect
                  className={styles.cropFrame}
                  strokeWidth={1.5 * px}
                  {...c}
                />
                <rect className={styles.cropMove} data-handle="move" {...c} />
                {HANDLES.map((h) => (
                  <rect
                    key={h}
                    className={[styles.handle, styles[`handle_${h}`]].join(" ")}
                    data-handle={h}
                    height={handleSize}
                    strokeWidth={px}
                    width={handleSize}
                    x={handleCenters[h].x - handleSize / 2}
                    y={handleCenters[h].y - handleSize / 2}
                  />
                ))}
              </g>
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}

/** A mark's number in a filled circle, as drawn on the image; for the mark list. */
export function ImageMarkBadge({ number }: { number: number }) {
  return <span className={styles.listBadge}>{number}</span>;
}
