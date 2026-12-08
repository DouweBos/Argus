/**
 * Decoding a candidate project icon (PNG, or an ICO's best entry), checking it
 * looks like an icon, and shrinking it to a small PNG every client can draw.
 * Plain JS on `pngjs`, so it runs wherever the host does.
 */

import { PNG } from "pngjs";

/** RGBA, row-major, top-down. */
export interface Bitmap {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The longest side the clients get; the largest badge is 22pt, so 64px covers 3x. */
export const ICON_SIDE = 64;
/** Smaller than this and it blurs at 2x. */
const MIN_SIDE = 32;
/**
 * Bigger than any real icon. Decoding is synchronous on the host's event loop,
 * so a huge image (a high-res logo, a decompression bomb) is refused from its
 * header rather than inflated.
 */
const MAX_SIDE = 4096;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** A PNG or ICO file's pixels; null for anything else or a file it can't read. */
export function decodeIcon(bytes: Buffer): Bitmap | null {
  try {
    if (bytes.subarray(0, 4).equals(PNG_SIGNATURE)) {
      return decodePng(bytes);
    }
    if (bytes.readUInt16LE(0) === 0 && bytes.readUInt16LE(2) === 1) {
      return decodeIco(bytes);
    }
  } catch {
    // A truncated or odd file isn't an icon we can trust.
  }

  return null;
}

function decodePng(bytes: Buffer): Bitmap | null {
  // IHDR's width and height follow the 8-byte signature and the chunk's length and type.
  if (bytes.readUInt32BE(16) > MAX_SIDE || bytes.readUInt32BE(20) > MAX_SIDE) {
    return null;
  }
  const png = PNG.sync.read(bytes);

  return { width: png.width, height: png.height, data: png.data };
}

/** The largest entry of a `.ico`: PNG payloads, or 32/24-bit bitmaps. */
function decodeIco(bytes: Buffer): Bitmap | null {
  const count = bytes.readUInt16LE(4);
  const entries = Array.from({ length: count }, (_, i) => {
    const at = 6 + i * 16;

    return {
      side: bytes[at] || 256,
      size: bytes.readUInt32LE(at + 8),
      offset: bytes.readUInt32LE(at + 12),
    };
  }).sort((a, b) => b.side - a.side);

  for (const entry of entries) {
    try {
      const payload = bytes.subarray(entry.offset, entry.offset + entry.size);
      const bitmap = payload.subarray(0, 4).equals(PNG_SIGNATURE)
        ? decodePng(payload)
        : decodeDib(payload);
      if (bitmap) {
        return bitmap;
      }
    } catch {
      // A truncated or odd entry; a smaller one may still be fine.
    }
  }

  return null;
}

/**
 * An ICO's bitmap entry: a BITMAPINFOHEADER, pixels (bottom-up, or top-down
 * when the height is negative), then a 1-bit mask.
 */
function decodeDib(dib: Buffer): Bitmap | null {
  const headerSize = dib.readUInt32LE(0);
  const width = dib.readInt32LE(4);
  const rawHeight = dib.readInt32LE(8);
  const topDown = rawHeight < 0;
  // The height counts the mask too.
  const height = Math.abs(rawHeight) / 2;
  const bpp = dib.readUInt16LE(14);
  const compression = dib.readUInt32LE(16);
  if (
    compression !== 0 ||
    (bpp !== 32 && bpp !== 24) ||
    width <= 0 ||
    width > MAX_SIDE ||
    !Number.isInteger(height) ||
    height > MAX_SIDE
  ) {
    return null;
  }
  const rowOf = (y: number): number => (topDown ? y : height - 1 - y);
  const stride = Math.ceil((width * bpp) / 32) * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const maskAt = headerSize + stride * height;
  const data = new Uint8Array(width * height * 4);
  let anyAlpha = false;
  for (let y = 0; y < height; y++) {
    const row = headerSize + rowOf(y) * stride;
    for (let x = 0; x < width; x++) {
      const src = row + x * (bpp / 8);
      const dst = (y * width + x) * 4;
      data[dst] = dib[src + 2]!;
      data[dst + 1] = dib[src + 1]!;
      data[dst + 2] = dib[src]!;
      data[dst + 3] = bpp === 32 ? dib[src + 3]! : 255;
      anyAlpha ||= bpp === 32 && data[dst + 3]! > 0;
    }
  }
  // 24-bit entries, and 32-bit ones whose alpha is all zero, take it from the mask.
  if (!anyAlpha && dib.length >= maskAt + maskStride * height) {
    for (let y = 0; y < height; y++) {
      const row = maskAt + rowOf(y) * maskStride;
      for (let x = 0; x < width; x++) {
        const masked = (dib[row + (x >> 3)]! >> (7 - (x & 7))) & 1;
        data[(y * width + x) * 4 + 3] = masked ? 0 : 255;
      }
    }
  }

  return { width, height, data };
}

/**
 * Whether a bitmap looks like an icon: square, big enough, mostly drawn, and
 * not one flat colour.
 */
export function looksLikeIcon(bitmap: Bitmap): boolean {
  const { width, height, data } = bitmap;
  if (Math.min(width, height) < MIN_SIDE) {
    return false;
  }
  if (Math.abs(width - height) > Math.max(width, height) * 0.02) {
    return false;
  }
  const pixels = width * height;
  let visible = 0;
  let opaque = 0;
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]!;
    if (alpha >= 16) {
      visible++;
      if (colors.size < 2) {
        // Quantised, so compression noise doesn't count as a second colour.
        colors.add(
          ((data[i]! >> 4) << 8) |
            ((data[i + 1]! >> 4) << 4) |
            (data[i + 2]! >> 4),
        );
      }
    }
    if (alpha === 255) {
      opaque++;
    }
  }
  if (visible < pixels * 0.05) {
    return false;
  }

  // A solid square of one colour is a placeholder, not an icon.
  return !(opaque === pixels && colors.size < 2);
}

/** Box-filter down to at most `side` on the longest edge, alpha-weighted. */
export function shrink(bitmap: Bitmap, side = ICON_SIDE): Bitmap {
  const { width, height, data } = bitmap;
  const scale = Math.min(1, side / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  if (outW === width && outH === height) {
    return bitmap;
  }
  const out = new Uint8Array(outW * outH * 4);
  for (let oy = 0; oy < outH; oy++) {
    const y0 = Math.floor((oy * height) / outH);
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * height) / outH));
    for (let ox = 0; ox < outW; ox++) {
      const x0 = Math.floor((ox * width) / outW);
      const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * width) / outW));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3]!;
          r += data[i]! * alpha;
          g += data[i + 1]! * alpha;
          b += data[i + 2]! * alpha;
          a += alpha;
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (oy * outW + ox) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(a / n);
    }
  }

  return { width: outW, height: outH, data: out };
}

export function encodePng(bitmap: Bitmap): Buffer {
  const png = new PNG({ width: bitmap.width, height: bitmap.height });
  png.data = Buffer.from(bitmap.data);

  return PNG.sync.write(png, { colorType: 6 });
}
