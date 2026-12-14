import { EMPTY_IMAGE_EDITS, type ImageEdits } from "@argus/client-core";
import { describe, expect, it } from "vitest";
import { cropPixels, flattenedType, type PaintContext, paintEdits } from "./flatten";

/** Records every call and property write, in order. */
function recorder() {
  const log: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => (...args: unknown[]) => {
        log.push(`${String(key)}(${args.map((a) => (typeof a === "number" ? Math.round(a) : typeof a)).join(",")})`);
      },
      set: (_t, key, value) => {
        log.push(`${String(key)}=${String(value)}`);

        return true;
      },
    },
  ) as PaintContext;

  return { ctx, log };
}

const image = {} as CanvasImageSource;
const natural = { width: 400, height: 200 };

describe("paintEdits", () => {
  it("rotates, redacts, crops, then draws", () => {
    const edits: ImageEdits = {
      rotation: 90,
      crop: { x: 0.5, y: 0.25, width: 0.5, height: 0.5 },
      marks: [{ id: "a", kind: "pin", x: 0.75, y: 0.5, width: 0, height: 0, note: "" }],
      strokes: [
        [
          { x: 0.6, y: 0.4 },
          { x: 0.9, y: 0.6 },
        ],
      ],
      redactions: [{ x: 0.5, y: 0.25, width: 0.25, height: 0.25 }],
    };
    const { ctx, log } = recorder();
    paintEdits(ctx, image, natural, edits);
    const i = (s: string) => log.findIndex((l) => l.startsWith(s));
    // Rotated 90° counter-clockwise the 400×200 image is 200×400; the crop starts at 100,100.
    expect(log[1]).toBe("translate(-100,-100)");
    expect(log).toContain("translate(0,400)");
    expect(i("drawImage")).toBeLessThan(i("fillRect"));
    expect(log[i("fillRect")]).toBe("fillRect(100,100,50,100)");
    expect(i("fillRect")).toBeLessThan(i("moveTo"));
    expect(i("moveTo")).toBeLessThan(i("arc"));
    expect(log[i("fillText")]).toBe("fillText(string,150,200)");
  });

  it("drops marks the crop cut off", () => {
    const edits: ImageEdits = {
      ...EMPTY_IMAGE_EDITS,
      crop: { x: 0.5, y: 0, width: 0.5, height: 1 },
      marks: [
        { id: "a", kind: "pin", x: 0.1, y: 0.1, width: 0, height: 0, note: "" },
        { id: "b", kind: "pin", x: 0.6, y: 0.1, width: 0, height: 0, note: "" },
      ],
    };
    const { ctx, log } = recorder();
    paintEdits(ctx, image, natural, edits);
    expect(log.filter((l) => l.startsWith("arc"))).toHaveLength(1);
  });
});

describe("cropPixels", () => {
  it("measures the crop of the rotated image", () => {
    expect(cropPixels(natural, { ...EMPTY_IMAGE_EDITS, rotation: 270, crop: { x: 0, y: 0, width: 0.5, height: 0.5 } })).toMatchObject({
      width: 100,
      height: 200,
    });
    expect(cropPixels(natural, EMPTY_IMAGE_EDITS)).toMatchObject({ x: 0, y: 0, width: 400, height: 200 });
  });
});

describe("flattenedType", () => {
  it("keeps a JPEG a JPEG", () => {
    expect(flattenedType("image/jpeg")).toBe("image/jpeg");
    expect(flattenedType("image/webp")).toBe("image/png");
  });
});
