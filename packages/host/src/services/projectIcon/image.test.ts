import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  type Bitmap,
  decodeIcon,
  encodePng,
  looksLikeIcon,
  shrink,
} from "./image";

/** A `side`-square bitmap: a red disc on transparency, or one flat colour. */
function bitmap(side: number, fill?: [number, number, number, number]): Bitmap {
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const inside =
        (x - side / 2) ** 2 + (y - side / 2) ** 2 < (side / 2.5) ** 2;
      const px = fill ?? (inside ? [220, 40, 40, 255] : [0, 0, 0, 0]);
      data.set(px, i);
    }
  }

  return { width: side, height: side, data };
}

function icoWith(payloads: { side: number; bytes: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + payloads.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(payloads.length, 4);
  let offset = header.length;
  payloads.forEach(({ side, bytes }, i) => {
    const at = 6 + i * 16;
    header[at] = side >= 256 ? 0 : side;
    header[at + 1] = side >= 256 ? 0 : side;
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(bytes.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += bytes.length;
  });

  return Buffer.concat([header, ...payloads.map((p) => p.bytes)]);
}

/** A 32-bit ICO bitmap entry: BITMAPINFOHEADER, bottom-up BGRA, empty mask. */
function dib32(source: Bitmap): Buffer {
  const { width, height, data } = source;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(width, 4);
  header.writeInt32LE(height * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = ((height - 1 - y) * width + x) * 4;
      pixels[d] = data[s + 2]!;
      pixels[d + 1] = data[s + 1]!;
      pixels[d + 2] = data[s]!;
      pixels[d + 3] = data[s + 3]!;
    }
  }
  const mask = Buffer.alloc(Math.ceil(width / 32) * 4 * height);

  return Buffer.concat([header, pixels, mask]);
}

describe("decodeIcon", () => {
  it("reads a PNG", () => {
    const decoded = decodeIcon(encodePng(bitmap(48)));

    expect(decoded).toMatchObject({ width: 48, height: 48 });
  });

  it("takes an ICO's biggest entry, PNG or bitmap", () => {
    const disc = bitmap(32);
    const ico = icoWith([
      { side: 16, bytes: encodePng(bitmap(16)) },
      { side: 32, bytes: dib32(disc) },
    ]);
    const decoded = decodeIcon(ico)!;

    expect(decoded.width).toBe(32);
    expect(Buffer.from(decoded.data).equals(Buffer.from(disc.data))).toBe(true);
  });

  it("is null for anything else", () => {
    expect(
      decodeIcon(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")),
    ).toBeNull();
    expect(decodeIcon(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBeNull();
  });
});

describe("looksLikeIcon", () => {
  it("accepts a square drawing", () => {
    expect(looksLikeIcon(bitmap(64))).toBe(true);
  });

  it("rejects one that's too small to stay sharp", () => {
    expect(looksLikeIcon(bitmap(16))).toBe(false);
  });

  it("rejects a wide banner", () => {
    const wide = bitmap(64);
    expect(
      looksLikeIcon({
        ...wide,
        width: 128,
        data: new Uint8Array(128 * 64 * 4).fill(200),
      }),
    ).toBe(false);
  });

  it("rejects a blank or flat placeholder", () => {
    expect(looksLikeIcon(bitmap(64, [0, 0, 0, 0]))).toBe(false);
    expect(looksLikeIcon(bitmap(64, [128, 128, 128, 255]))).toBe(false);
  });
});

describe("shrink", () => {
  it("scales down to 64px, keeping the drawing", () => {
    const small = shrink(bitmap(1024));

    expect(small).toMatchObject({ width: 64, height: 64 });
    expect(looksLikeIcon(small)).toBe(true);
    const centre = (32 * 64 + 32) * 4;
    expect([...small.data.subarray(centre, centre + 4)]).toEqual([
      220, 40, 40, 255,
    ]);
  });

  it("never scales up", () => {
    expect(shrink(bitmap(48)).width).toBe(48);
  });

  it("encodes to a PNG pngjs reads back", () => {
    const png = PNG.sync.read(encodePng(shrink(bitmap(256))));

    expect([png.width, png.height]).toEqual([64, 64]);
  });
});
