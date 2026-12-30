/** Pixel size read from an image's header, so clients can hold its space before the bytes arrive. */
export interface ImageSize {
  height: number;
  width: number;
}

function valid(width: number, height: number): ImageSize | null {
  return width > 0 && height > 0 ? { width, height } : null;
}

function png(b: Buffer): ImageSize | null {
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) {
    return null;
  }

  return valid(b.readUInt32BE(16), b.readUInt32BE(20));
}

function gif(b: Buffer): ImageSize | null {
  if (b.length < 10 || b.toString("ascii", 0, 3) !== "GIF") {
    return null;
  }

  return valid(b.readUInt16LE(6), b.readUInt16LE(8));
}

function jpeg(b: Buffer): ImageSize | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) {
    return null;
  }
  let at = 2;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) {
      at += 1;
      continue;
    }
    const marker = b[at + 1];
    // SOF0–SOF15, minus DHT (C4), JPG (C8) and DAC (CC).
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return valid(b.readUInt16BE(at + 7), b.readUInt16BE(at + 5));
    }
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      at += 2;
      continue;
    }
    at += 2 + b.readUInt16BE(at + 2);
  }

  return null;
}

function webp(b: Buffer): ImageSize | null {
  if (
    b.length < 30 ||
    b.toString("ascii", 0, 4) !== "RIFF" ||
    b.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }
  const chunk = b.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return valid(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
  }
  if (chunk === "VP8L") {
    const bits = b.readUInt32LE(21);

    return valid((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
  }
  if (chunk === "VP8 ") {
    return valid(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
  }

  return null;
}

/** PNG, JPEG, GIF or WebP dimensions from the first bytes of the file; null when unknown. */
export function imageSize(head: Buffer): ImageSize | null {
  try {
    return png(head) ?? jpeg(head) ?? gif(head) ?? webp(head);
  } catch {
    return null;
  }
}
