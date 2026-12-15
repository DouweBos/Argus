import type { ImageEdits } from "@argus/client-core";
import type { ComposerDraftImageEdits } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  assignStrokeIds,
  fromWireEdits,
  fromWireImage,
  sameEdits,
  toWireEdits,
  toWireImage,
} from "./composerDraftWire";

const WIRE: ComposerDraftImageEdits = {
  rotation: 90,
  crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 },
  marks: [
    {
      id: "m1",
      kind: "pin",
      x: 0.3,
      y: 0.4,
      width: 0,
      height: 0,
      note: "here",
    },
    {
      id: "m2",
      kind: "arrow",
      x: 0.1,
      y: 0.1,
      width: 0.2,
      height: -0.1,
      note: "",
    },
  ],
  strokes: [
    {
      id: "s-a",
      points: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.5 },
      ],
    },
    { id: "s-b", points: [{ x: 0.9, y: 0.1 }] },
  ],
  redactions: [{ x: 0.7, y: 0.7, width: 0.1, height: 0.1 }],
};

describe("composer draft image edits mapping", () => {
  it("round-trips the wire edits losslessly, stroke ids included", () => {
    const { edits, strokeIds } = fromWireEdits(WIRE);
    expect(edits.strokes).toEqual([
      [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.5 },
      ],
      [{ x: 0.9, y: 0.1 }],
    ]);
    expect(toWireEdits(edits, strokeIds)).toEqual(WIRE);
  });

  it("round-trips the web's edits losslessly", () => {
    const edits: ImageEdits = {
      rotation: 270,
      crop: null,
      marks: [
        {
          id: "m",
          kind: "box",
          x: 0.1,
          y: 0.1,
          width: 0.3,
          height: 0.2,
          note: "n",
        },
      ],
      strokes: [[{ x: 0.2, y: 0.3 }]],
      redactions: [],
    };
    expect(fromWireEdits(toWireEdits(edits)).edits).toEqual(edits);
  });

  it("keeps a stroke's id across an edit and gives a new stroke a fresh one", () => {
    const { edits, strokeIds } = fromWireEdits(WIRE);
    const drawn = [edits.strokes[1]!, [{ x: 0.4, y: 0.4 }]];
    const ids = assignStrokeIds(drawn, {
      strokes: edits.strokes,
      ids: strokeIds,
    });
    expect(ids[0]).toBe("s-b");
    expect(ids[1]).not.toBe("s-a");
    expect(ids[1]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("compares edits by value, whatever the key order", () => {
    const { edits } = fromWireEdits(WIRE);
    const reordered: ImageEdits = {
      ...edits,
      marks: edits.marks.map(({ note, kind, id, ...r }) => ({
        ...r,
        id,
        kind,
        note,
      })),
    };
    expect(sameEdits(edits, reordered)).toBe(true);
    expect(sameEdits(edits, { ...edits, rotation: 0 })).toBe(false);
  });

  it("sends the original bytes and the edits, not the flattened copy", () => {
    const image = fromWireImage({
      id: "i1",
      data: "AAA",
      media_type: "image/png",
      edits: WIRE,
    });
    const flattened = {
      ...image,
      edited: {
        attachment: { data: "BBB", media_type: "image/jpeg" },
        previewUrl: "blob:x",
      },
    };
    expect(toWireImage(flattened)).toEqual({
      id: "i1",
      data: "AAA",
      media_type: "image/png",
      edits: WIRE,
      source: null,
    });
  });
});
