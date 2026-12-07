/** An app icon (Argus's `build/icon.png` unless an embedder passes its own) at the sizes Windows and Linux packages want. */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { ROOT } from "../host-staging";

const require = createRequire(path.join(ROOT, "packages/host/package.json"));
interface Png {
  width: number;
  height: number;
  data: Buffer;
}
// pngjs is the host's dependency, not the root's.
const { PNG } = require("pngjs") as {
  PNG: {
    new (size: { width: number; height: number }): Png;
    sync: { read: (buffer: Buffer) => Png; write: (png: Png) => Buffer };
  };
};

export const ICON = path.join(ROOT, "build/icon.png");

/** Box-filtered downscale of a square PNG (Argus's by default); plenty for a 1024px source. */
export function writeIcon(size: number, dest: string, source = ICON): void {
  const src = PNG.sync.read(fs.readFileSync(source));
  const out = new PNG({ width: size, height: size });
  const scale = src.width / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let sy = Math.floor(y * scale); sy < (y + 1) * scale; sy++) {
        for (let sx = Math.floor(x * scale); sx < (x + 1) * scale; sx++) {
          const i = (sy * src.width + sx) * 4;
          for (let c = 0; c < 4; c++) {
            sum[c] += src.data[i + c];
          }
          n++;
        }
      }
      const o = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) {
        out.data[o + c] = Math.round(sum[c] / n);
      }
    }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, PNG.sync.write(out));
}
