import { describe, expect, it } from "vitest";
import {
  dragCrop,
  fitAspect,
  isSlip,
  isStrokeSlip,
  rectBetween,
} from "./cropGeometry";
import { commitEdit, redoEdit, startHistory, undoEdit } from "./editHistory";
import {
  EMPTY_IMAGE_EDITS,
  finishImageEdits,
  hasImageEdits,
  type ImageEdits,
  type ImageMark,
  imageNotesText,
  marksOutsideCrop,
  rotateLeft,
  withImageNotes,
} from "./imageEdits";

const mark = (
  kind: ImageMark["kind"],
  x: number,
  y: number,
  note = "",
  w = 0,
  h = 0,
): ImageMark => ({
  id: `${kind}-${x}-${y}`,
  kind,
  x,
  y,
  width: w,
  height: h,
  note,
});

describe("imageNotesText", () => {
  it("matches the Mac's format", () => {
    expect(
      imageNotesText(
        [
          mark("box", 0.1, 0.1, " wrong color "),
          mark("pin", 0.5, 0.5),
          mark("arrow", 0, 0, "here"),
        ],
        3,
      ),
    ).toBe(
      "[Annotated image 3: the numbers below are drawn on it]\n1. Box: wrong color\n2. Pin\n3. Arrow: here",
    );
  });

  it("sends nothing without numbered marks", () => {
    expect(imageNotesText([], 1)).toBeNull();
  });
});

describe("withImageNotes", () => {
  it("appends each annotated image's notes after the message, numbered by attachment", () => {
    const edits: ImageEdits = {
      ...EMPTY_IMAGE_EDITS,
      marks: [mark("pin", 0.2, 0.2, "too tight"), mark("box", 0, 0)],
    };
    expect(withImageNotes("fix spacing", [{}, { edits }])).toBe(
      "fix spacing\n\n[Annotated image 2: the numbers below are drawn on it]\n1. Pin: too tight\n2. Box",
    );
  });

  it("stands in for an empty message", () => {
    const edits: ImageEdits = {
      ...EMPTY_IMAGE_EDITS,
      marks: [mark("pin", 0.2, 0.2)],
    };
    expect(withImageNotes("", [{ edits }])).toBe(
      "(see the annotated image)\n\n[Annotated image 1: the numbers below are drawn on it]\n1. Pin",
    );
  });

  it("leaves a crop or redaction alone", () => {
    const edits: ImageEdits = {
      ...EMPTY_IMAGE_EDITS,
      rotation: 90,
      redactions: [{ x: 0, y: 0, width: 1, height: 1 }],
    };
    expect(withImageNotes("hi", [{ edits }])).toBe("hi");
  });
});

describe("rotateLeft", () => {
  it("remaps every coordinate counter-clockwise", () => {
    const e: ImageEdits = {
      rotation: 270,
      crop: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
      marks: [mark("pin", 1, 0), mark("arrow", 0.1, 0.2, "", 0.3, 0.4)],
      strokes: [[{ x: 0, y: 0 }]],
      redactions: [{ x: 0.5, y: 0.5, width: 0.5, height: 0.25 }],
    };
    const r = rotateLeft(e);
    expect(r.rotation).toBe(0);
    expect(r.crop?.x).toBeCloseTo(0.2);
    expect(r.crop?.y).toBeCloseTo(0.6);
    expect(r.crop?.width).toBeCloseTo(0.4);
    expect(r.crop?.height).toBeCloseTo(0.3);
    // The top-right corner turns to the top-left.
    expect(r.marks[0]).toMatchObject({ x: 0, y: 0 });
    const arrow = r.marks[1]!;
    expect([arrow.x, arrow.y, arrow.width, arrow.height]).toEqual([
      0.2, 0.9, 0.4, -0.3,
    ]);
    expect(r.strokes[0]).toEqual([{ x: 0, y: 1 }]);
    expect(r.redactions[0]).toEqual({ x: 0.5, y: 0, width: 0.25, height: 0.5 });
  });

  it("comes back to where it started after four turns", () => {
    const e: ImageEdits = {
      ...EMPTY_IMAGE_EDITS,
      marks: [mark("box", 0.1, 0.2, "", 0.3, 0.1)],
    };
    const back = rotateLeft(rotateLeft(rotateLeft(rotateLeft(e))));
    expect(back.rotation).toBe(0);
    expect(back.marks[0]!.x).toBeCloseTo(0.1);
    expect(back.marks[0]!.y).toBeCloseTo(0.2);
    expect(back.marks[0]!.width).toBeCloseTo(0.3);
  });
});

describe("crop and marks", () => {
  const e: ImageEdits = {
    ...EMPTY_IMAGE_EDITS,
    crop: { x: 0.5, y: 0, width: 0.5, height: 1 },
    marks: [
      mark("pin", 0.1, 0.1),
      mark("pin", 0.7, 0.5),
      mark("box", 0.2, 0.2, "", 0.5, 0.5),
    ],
  };

  it("counts and drops marks whose badge the crop cuts off", () => {
    expect(marksOutsideCrop(e)).toBe(2);
    expect(finishImageEdits(e).marks.map((m) => m.x)).toEqual([0.7]);
  });

  it("forgets a crop of the whole image", () => {
    const whole = finishImageEdits({
      ...EMPTY_IMAGE_EDITS,
      crop: { x: 0, y: 0, width: 1, height: 1 },
    });
    expect(whole.crop).toBeNull();
    expect(hasImageEdits(whole)).toBe(false);
  });
});

describe("crop geometry", () => {
  const size = { width: 1000, height: 500 };
  const whole = { x: 0, y: 0, width: 1, height: 1 };

  it("fits an aspect inside the frame, centred", () => {
    expect(fitAspect(whole, "1:1", size)).toEqual({
      x: 0.25,
      y: 0,
      width: 0.5,
      height: 1,
    });
    expect(fitAspect(whole, "free", size)).toBe(whole);
  });

  it("drags a corner and keeps the frame in the image", () => {
    const r = dragCrop(whole, "se", { x: -0.5, y: -0.5 }, "free", size);
    expect(r).toEqual({ x: 0, y: 0, width: 0.5, height: 0.5 });
    const moved = dragCrop(r, "move", { x: 0.9, y: -0.2 }, "free", size);
    expect(moved).toEqual({ x: 0.5, y: 0, width: 0.5, height: 0.5 });
  });

  it("keeps the last valid frame below 16 px", () => {
    const r = { x: 0, y: 0, width: 0.5, height: 0.5 };
    expect(dragCrop(r, "e", { x: -0.495, y: 0 }, "free", size)).toBe(r);
    expect(dragCrop(r, "w", { x: 0.6, y: 0 }, "free", size)).toBe(r);
  });

  it("holds the aspect while dragging a corner", () => {
    const r = dragCrop(whole, "se", { x: -0.5, y: 0 }, "1:1", size);
    expect(r.width * size.width).toBeCloseTo(r.height * size.height);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
  });

  it("treats short drags as slips", () => {
    expect(
      isSlip(rectBetween({ x: 0, y: 0 }, { x: 0.004, y: 0.004 }), size, 6),
    ).toBe(true);
    expect(isSlip(rectBetween({ x: 0, y: 0 }, { x: 0.1, y: 0 }), size, 6)).toBe(
      false,
    );
    expect(
      isStrokeSlip(
        [
          { x: 0, y: 0 },
          { x: 0.001, y: 0.001 },
        ],
        size,
        6,
      ),
    ).toBe(true);
  });
});

describe("edit history", () => {
  it("undoes and redoes, folding one note's typing into a step", () => {
    const a = EMPTY_IMAGE_EDITS;
    const b: ImageEdits = { ...a, marks: [mark("pin", 0.5, 0.5)] };
    const c: ImageEdits = { ...b, marks: [{ ...b.marks[0]!, note: "h" }] };
    const d: ImageEdits = { ...b, marks: [{ ...b.marks[0]!, note: "hi" }] };
    let h = commitEdit(startHistory(a), b);
    h = commitEdit(h, c, "note:1");
    h = commitEdit(h, d, "note:1");
    expect(h.past).toEqual([a, b]);
    h = undoEdit(h);
    expect(h.present).toBe(b);
    h = redoEdit(h);
    expect(h.present).toBe(d);
    expect(undoEdit(startHistory(a)).present).toBe(a);
  });
});
