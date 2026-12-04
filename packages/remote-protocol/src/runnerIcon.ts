import type { RunnerIcon, RunnerIconPath } from "./models/llm";

/** Larger marks are almost certainly not a logo; refuse rather than ship them. */
export const MAX_RUNNER_SVG_BYTES = 64 * 1024;

const ALLOWED_ELEMENTS = new Set(["svg", "g", "path", "title", "desc"]);
const PATH_DATA = /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/;
const TAG = /<\s*(\/?)\s*([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function attributes(raw: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of raw.matchAll(ATTR)) {
    out.set(m[1]!.toLowerCase(), (m[2] ?? m[3] ?? "").trim());
  }

  return out;
}

/** Merge `style="fill:none; …"` into the attribute map so both spellings count. */
function withStyle(attrs: Map<string, string>): Map<string, string> {
  const style = attrs.get("style");
  if (style) {
    for (const decl of style.split(";")) {
      const [k, v] = decl.split(":");
      if (k && v) {
        attrs.set(k.trim().toLowerCase(), v.trim());
      }
    }
  }

  return attrs;
}

/** Anything a filled, untransformed, opaque shape can't represent. */
function unrepresentable(attrs: Map<string, string>): boolean {
  const stroke = attrs.get("stroke");
  const opacity = Number(
    attrs.get("opacity") ?? attrs.get("fill-opacity") ?? 1,
  );

  return (
    attrs.has("transform") ||
    attrs.has("clip-path") ||
    attrs.has("mask") ||
    attrs.has("filter") ||
    (stroke !== undefined && stroke !== "none") ||
    opacity < 1
  );
}

function viewBoxOf(attrs: Map<string, string>): number[] | null {
  const box = attrs.get("viewbox");
  const parts = box
    ? box.split(/[\s,]+/).map(Number)
    : [
        0,
        0,
        parseFloat(attrs.get("width") ?? ""),
        parseFloat(attrs.get("height") ?? ""),
      ];

  return parts.length === 4 &&
    parts.every(Number.isFinite) &&
    parts[2]! > 0 &&
    parts[3]! > 0
    ? parts
    : null;
}

/**
 * Reduce an SVG to the filled paths of a monochrome mark, or null when it
 * holds anything else. Only path data survives, so scripts, event handlers,
 * external references and styles can never reach a client.
 */
export function svgToRunnerIcon(markup: string): RunnerIcon | null {
  if (
    markup.length > MAX_RUNNER_SVG_BYTES ||
    /<!(DOCTYPE|ENTITY)|<\?(?!xml\b)/i.test(markup)
  ) {
    return null;
  }

  const source = markup
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?xml[\s\S]*?\?>/, "");
  let box: number[] | null = null;
  const paths: RunnerIconPath[] = [];
  // Each open <svg>/<g>'s fill, so a path inherits its nearest ancestor's.
  const fills: (string | undefined)[] = [];

  for (const m of source.matchAll(TAG)) {
    const closing = m[1] === "/";
    const name = m[2]!.toLowerCase();
    if (!ALLOWED_ELEMENTS.has(name)) {
      return null;
    }
    if (closing) {
      if (name === "g") {
        fills.pop();
      }
      continue;
    }

    const attrs = withStyle(attributes(m[3] ?? ""));
    if (unrepresentable(attrs)) {
      return null;
    }
    const selfClosing = /\/\s*$/.test(m[3] ?? "");

    if (name === "svg") {
      if (box) {
        return null;
      }
      box = viewBoxOf(attrs);
      if (!box) {
        return null;
      }
      fills.push(attrs.get("fill"));
    } else if (name === "g" && !selfClosing) {
      fills.push(attrs.get("fill"));
    } else if (name === "path") {
      const d = (attrs.get("d") ?? "").replace(/\s+/g, " ").trim();
      if (!d || !PATH_DATA.test(d)) {
        return null;
      }
      const fill =
        attrs.get("fill") ?? [...fills].reverse().find((f) => f !== undefined);
      if (fill !== "none") {
        paths.push({ d, evenOdd: attrs.get("fill-rule") === "evenodd" });
      }
    }
  }

  if (!box || paths.length === 0) {
    return null;
  }

  const [minX, minY, width, height] = box as [number, number, number, number];

  return { minX, minY, width, height, paths };
}
