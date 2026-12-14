import {
  type CropHandle,
  dragCrop,
  EMPTY_IMAGE_EDITS,
  type FractionPoint,
  type FractionRect,
  type ImageEdits,
  rectBetween,
} from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { useRef, useState } from "react";
import {
  type ImageEditorDraft,
  type ImageEditorTool,
  ImageEditorCanvas,
  ImageMarkBadge,
} from "./ImageEditorCanvas";

const SRC =
  "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&h=800&fit=crop";
const W = 1200;
const H = 800;

const marked: ImageEdits = {
  rotation: 0,
  crop: null,
  marks: [
    {
      id: "1",
      kind: "pin",
      x: 0.22,
      y: 0.3,
      width: 0,
      height: 0,
      note: "too tight",
    },
    {
      id: "2",
      kind: "box",
      x: 0.45,
      y: 0.15,
      width: 0.3,
      height: 0.25,
      note: "",
    },
    {
      id: "3",
      kind: "arrow",
      x: 0.15,
      y: 0.8,
      width: 0.25,
      height: -0.2,
      note: "this",
    },
  ],
  strokes: [
    [
      { x: 0.6, y: 0.7 },
      { x: 0.65, y: 0.75 },
      { x: 0.72, y: 0.72 },
      { x: 0.8, y: 0.78 },
    ],
  ],
  redactions: [{ x: 0.78, y: 0.05, width: 0.18, height: 0.08 }],
};

const meta: Meta<typeof ImageEditorCanvas> = {
  title: "Components/ImageEditorCanvas",
  component: ImageEditorCanvas,
  tags: ["autodocs"],
  args: { src: SRC, imageWidth: W, imageHeight: H, tool: "pin", edits: marked },
  decorators: [
    (Story) => (
      <div
        style={{
          width: 720,
          height: 480,
          background: "var(--bg-tertiary)",
          padding: 16,
        }}
      >
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof ImageEditorCanvas>;

export const Empty: Story = { args: { edits: EMPTY_IMAGE_EDITS } };

/** Pins, a box and an arrow numbered in order, a stroke and a redaction. */
export const Marked: Story = {};

export const FocusedMark: Story = { args: { focusedMarkId: "2" } };

/** Every tool but Crop shows only the cropped region. */
export const Cropped: Story = {
  args: {
    edits: { ...marked, crop: { x: 0.1, y: 0.1, width: 0.6, height: 0.6 } },
  },
};

/** The whole image under the crop frame; what's drawn is dimmed and can't be edited. */
export const CropTool: Story = {
  args: {
    tool: "crop",
    edits: { ...marked, crop: { x: 0.1, y: 0.1, width: 0.6, height: 0.6 } },
  },
};

export const DraftBox: Story = {
  args: {
    tool: "box",
    draft: { kind: "box", rect: { x: 0.3, y: 0.5, width: 0.25, height: 0.2 } },
  },
};

export const DraftArrow: Story = {
  args: {
    tool: "arrow",
    draft: {
      kind: "arrow",
      tail: { x: 0.5, y: 0.5 },
      head: { x: 0.7, y: 0.3 },
    },
  },
};

export const MarkBadges: Story = {
  render: () => (
    <div style={{ display: "flex", gap: 8 }}>
      {[1, 2, 3, 12].map((n) => (
        <ImageMarkBadge key={n} number={n} />
      ))}
    </div>
  ),
};

function Playground() {
  const [tool, setTool] = useState<ImageEditorTool>("box");
  const [edits, setEdits] = useState<ImageEdits>(EMPTY_IMAGE_EDITS);
  const [draft, setDraft] = useState<ImageEditorDraft | null>(null);
  const start = useRef<{
    p: FractionPoint;
    handle: CropHandle | null;
    crop: FractionRect;
  } | null>(null);
  const size = { width: W, height: H };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        height: "100%",
      }}
    >
      <div style={{ display: "flex", gap: 8 }}>
        {(["crop", "pin", "box", "arrow", "draw", "redact"] as const).map(
          (t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTool(t)}
              disabled={t === tool}
            >
              {t}
            </button>
          ),
        )}
      </div>
      <ImageEditorCanvas
        draft={draft}
        edits={edits}
        imageHeight={H}
        imageWidth={W}
        src={SRC}
        tool={tool}
        onPointerDown={(p, handle) => {
          start.current = {
            p,
            handle,
            crop: edits.crop ?? { x: 0, y: 0, width: 1, height: 1 },
          };
          if (tool === "pin") {
            setEdits((e) => ({
              ...e,
              marks: [
                ...e.marks,
                {
                  id: String(Date.now()),
                  kind: "pin",
                  ...p,
                  width: 0,
                  height: 0,
                  note: "",
                },
              ],
            }));
          }
        }}
        onPointerMove={(p) => {
          const s = start.current;
          if (!s) {
            return;
          }
          if (tool === "crop" && s.handle) {
            const crop = dragCrop(
              s.crop,
              s.handle,
              { x: p.x - s.p.x, y: p.y - s.p.y },
              "free",
              size,
            );
            setEdits((e) => ({ ...e, crop }));
          } else if (tool === "box" || tool === "redact") {
            setDraft({ kind: tool, rect: rectBetween(s.p, p) });
          } else if (tool === "arrow") {
            setDraft({ kind: "arrow", tail: s.p, head: p });
          } else if (tool === "draw") {
            setDraft((d) => ({
              kind: "stroke",
              points: [...(d?.kind === "stroke" ? d.points : [s.p]), p],
            }));
          }
        }}
        onPointerUp={() => {
          const d = draft;
          start.current = null;
          setDraft(null);
          if (!d) {
            return;
          }
          setEdits((e) => {
            const id = String(Date.now());
            if (d.kind === "box" || d.kind === "redact") {
              return d.kind === "box"
                ? {
                    ...e,
                    marks: [
                      ...e.marks,
                      { id, kind: "box", ...d.rect, note: "" },
                    ],
                  }
                : { ...e, redactions: [...e.redactions, d.rect] };
            }
            if (d.kind === "stroke") {
              return { ...e, strokes: [...e.strokes, d.points] };
            }
            if (d.kind !== "arrow") {
              return e;
            }

            return {
              ...e,
              marks: [
                ...e.marks,
                {
                  id,
                  kind: "arrow",
                  x: d.tail.x,
                  y: d.tail.y,
                  width: d.head.x - d.tail.x,
                  height: d.head.y - d.tail.y,
                  note: "",
                },
              ],
            };
          });
        }}
      />
    </div>
  );
}

/** Draw on it: the gestures wired the way the web client's editor wires them. */
export const Interactive: Story = { render: () => <Playground /> };
