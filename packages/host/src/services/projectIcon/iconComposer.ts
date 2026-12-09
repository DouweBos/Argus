/**
 * Xcode's Icon Composer icons (`AppIcon.icon/`): a background fill and image
 * layers described by `icon.json`, flattened into one bitmap the way the light
 * appearance shows them, minus the glass effects.
 */

import { type Bitmap, ICON_SIDE, shrink } from "./image";

/** Icon Composer lays everything out on a 1024pt canvas. */
const CANVAS = 1024;

type Rgba = [number, number, number, number];

interface Position {
  scale?: number;
  "translation-in-points"?: [number, number];
}

interface Specialized<T> {
  appearance?: string;
  value: T;
}

interface Layer {
  hidden?: boolean;
  "image-name"?: string;
  "image-name-specializations"?: Specialized<string>[];
  position?: Position;
}

interface IconJson {
  fill?: unknown;
  "fill-specializations"?: Specialized<unknown>[];
  groups?: { hidden?: boolean; layers?: Layer[]; position?: Position }[];
}

/** The light (unqualified) value of a specialised property. */
function light<T>(
  plain: T | undefined,
  specialized: Specialized<T>[] | undefined,
): T | undefined {
  return plain ?? specialized?.find((s) => !s.appearance)?.value;
}

/** `srgb:0.29,0.87,0.50,1.0`, `display-p3:…`, `gray:0.5,1` as 0–255 RGBA. */
export function parseColor(text: unknown): Rgba | null {
  if (typeof text !== "string") {
    return null;
  }
  const [space, list] = text.split(":");
  const n = (list ?? "").split(",").map(Number);
  if (n.some((v) => !Number.isFinite(v))) {
    return null;
  }
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  if (space === "gray" && n.length >= 1) {
    return [byte(n[0]!), byte(n[0]!), byte(n[0]!), byte(n[1] ?? 1)];
  }
  if (n.length < 3) {
    return null;
  }

  return [byte(n[0]!), byte(n[1]!), byte(n[2]!), byte(n[3] ?? 1)];
}

/** The fill as a colour at each (u, v) in 0–1, top-left origin. */
function fillOf(value: unknown): ((u: number, v: number) => Rgba) | null {
  // "automatic" (or none): Icon Composer's default, a near-white backdrop.
  if (value === undefined || value === "automatic") {
    return () => [242, 242, 247, 255];
  }
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const fill = value as {
    solid?: string;
    "automatic-gradient"?: string;
    "linear-gradient"?: string[];
    orientation?: {
      start?: { x: number; y: number };
      stop?: { x: number; y: number };
    };
  };
  const solid = parseColor(fill.solid ?? fill["automatic-gradient"]);
  if (solid) {
    return () => solid;
  }
  const stops = (fill["linear-gradient"] ?? []).map(parseColor);
  if (stops.length < 2 || stops.some((s) => !s)) {
    return null;
  }
  const [from, to] = [stops[0]!, stops[stops.length - 1]!];
  const start = fill.orientation?.start ?? { x: 0.5, y: 0 };
  const stop = fill.orientation?.stop ?? { x: 0.5, y: 1 };
  const dx = stop.x - start.x;
  const dy = stop.y - start.y;
  const length = dx * dx + dy * dy || 1;

  return (u, v) => {
    const t = Math.min(
      1,
      Math.max(0, ((u - start.x) * dx + (v - start.y) * dy) / length),
    );

    return from.map((c, i) => Math.round(c + (to[i]! - c) * t)) as Rgba;
  };
}

/** `top` drawn over `out` at (left, top), "source over". */
function drawOver(out: Bitmap, top: Bitmap, left: number, topY: number): void {
  for (let y = 0; y < top.height; y++) {
    const oy = topY + y;
    if (oy < 0 || oy >= out.height) {
      continue;
    }
    for (let x = 0; x < top.width; x++) {
      const ox = left + x;
      if (ox < 0 || ox >= out.width) {
        continue;
      }
      const s = (y * top.width + x) * 4;
      const d = (oy * out.width + ox) * 4;
      const a = top.data[s + 3]! / 255;
      if (a === 0) {
        continue;
      }
      const da = out.data[d + 3]! / 255;
      const oa = a + da * (1 - a);
      for (let c = 0; c < 3; c++) {
        out.data[d + c] = Math.round(
          (top.data[s + c]! * a + out.data[d + c]! * da * (1 - a)) / oa,
        );
      }
      out.data[d + 3] = Math.round(oa * 255);
    }
  }
}

/** The image files an `icon.json` draws, light appearance, bottom layer first. */
export function iconComposerImages(iconJson: string): string[] {
  return layersOf(JSON.parse(iconJson) as IconJson).map((l) => l.image);
}

function layersOf(
  icon: IconJson,
): { image: string; scale: number; dx: number; dy: number }[] {
  const out: { image: string; scale: number; dx: number; dy: number }[] = [];
  // The first group and layer are on top, so walk them backwards.
  for (const group of [...(icon.groups ?? [])].reverse()) {
    if (group.hidden) {
      continue;
    }
    for (const layer of [...(group.layers ?? [])].reverse()) {
      const image = light(
        layer["image-name"],
        layer["image-name-specializations"],
      );
      if (layer.hidden || !image) {
        continue;
      }
      const g = group.position;
      const l = layer.position;
      out.push({
        image,
        scale: (g?.scale ?? 1) * (l?.scale ?? 1),
        dx:
          (g?.["translation-in-points"]?.[0] ?? 0) +
          (l?.["translation-in-points"]?.[0] ?? 0),
        dy:
          (g?.["translation-in-points"]?.[1] ?? 0) +
          (l?.["translation-in-points"]?.[1] ?? 0),
      });
    }
  }

  return out;
}

/**
 * The icon `icon.json` describes, `ICON_SIDE` square. `image` loads a layer by
 * its file name in `Assets/`; null when the fill can't be read or no layer loads.
 */
export function renderIconComposer(
  iconJson: string,
  image: (name: string) => Bitmap | null,
): Bitmap | null {
  const icon = JSON.parse(iconJson) as IconJson;
  const fill = fillOf(light(icon.fill, icon["fill-specializations"]));
  if (!fill) {
    return null;
  }
  const side = ICON_SIDE;
  const out: Bitmap = {
    width: side,
    height: side,
    data: new Uint8Array(side * side * 4),
  };
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      out.data.set(
        fill((x + 0.5) / side, (y + 0.5) / side),
        (y * side + x) * 4,
      );
    }
  }
  let drawn = 0;
  for (const layer of layersOf(icon)) {
    const bitmap = image(layer.image);
    if (!bitmap) {
      continue;
    }
    const k = (side / CANVAS) * layer.scale;
    const w = Math.max(1, Math.round(bitmap.width * k));
    const h = Math.max(1, Math.round(bitmap.height * k));
    const sized = shrink(bitmap, Math.max(w, h));
    drawOver(
      out,
      sized,
      Math.round((side - sized.width) / 2 + (layer.dx * side) / CANVAS),
      Math.round((side - sized.height) / 2 + (layer.dy * side) / CANVAS),
    );
    drawn++;
  }

  return drawn > 0 ? out : null;
}
