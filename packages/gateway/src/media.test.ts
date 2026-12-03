import { describe, expect, it } from "vitest";
import {
  allocStreamId,
  buildConfigBody,
  buildFrameBody,
  MEDIA_CONFIG,
  MEDIA_FRAME,
} from "./media";

describe("media framing", () => {
  it("lays a frame out as type, key flag, stream id, timestamp, payload", () => {
    const body = buildFrameBody(7, new Uint8Array([1, 2, 3]), true, 1.5);
    const view = new DataView(body.buffer);
    expect(view.getUint8(0)).toBe(MEDIA_FRAME);
    expect(view.getUint8(1)).toBe(1);
    expect(view.getUint16(2, true)).toBe(7);
    expect(view.getFloat64(4, true)).toBe(1.5);
    expect([...body.subarray(12)]).toEqual([1, 2, 3]);
  });

  it("carries the codec string and description after the dimensions", () => {
    const body = buildConfigBody(2, {
      codec: "avc1",
      codedWidth: 640,
      codedHeight: 480,
      description: new Uint8Array([9]),
    });
    const view = new DataView(body.buffer);
    expect(view.getUint8(0)).toBe(MEDIA_CONFIG);
    expect(view.getUint16(12, true)).toBe(640);
    expect(view.getUint16(14, true)).toBe(480);
    expect(new TextDecoder().decode(body.subarray(17, 21))).toBe("avc1");
    expect(body[21]).toBe(9);
  });

  it("never hands out stream id 0", () => {
    const ids = new Set(Array.from({ length: 70_000 }, () => allocStreamId()));
    expect(ids.has(0)).toBe(false);
  });
});
