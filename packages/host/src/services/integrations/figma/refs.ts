export interface FigmaRef {
  fileKey: string;
  /** API form, `12:34`. Null when the link points at the whole file. */
  nodeId: string | null;
}

const FILE_URL =
  /^https?:\/\/(?:www\.)?figma\.com\/(?:design|file|proto)\/([A-Za-z0-9]+)(?:\/branch\/([A-Za-z0-9]+))?(?:\/[^?#]*)?(?:\?([^#]*))?/;
const FIGMA_URL = /^https?:\/\/(?:[a-z0-9-]+\.)?figma\.com(?:\/([^/?#]*))?/i;
const NODE_ID = /^I?\d+:\d+(?:;\d+:\d+)*$/;

/** Figma file kinds that aren't design files, by their path segment. */
const OTHER_KINDS: Record<string, string> = {
  board: "a FigJam board",
  slides: "a Figma Slides deck",
  make: "a Figma Make file",
  site: "a Figma Sites file",
  buzz: "a Figma Buzz file",
  deck: "a Figma Slides deck",
};

/** The file and frame a figma.com link points at, or null for anything else. */
export function parseFigmaUrl(url: string): FigmaRef | null {
  const match = FILE_URL.exec(url.trim());
  if (!match) {
    return null;
  }
  const nodeParam = new URLSearchParams(match[3] ?? "").get("node-id");

  // Links carry `12-34`; the API wants `12:34`.
  return {
    // Branch links must read the branch file; the main key serves the main file's version.
    fileKey: match[2] ?? match[1],
    nodeId: nodeParam ? nodeParam.replaceAll("-", ":") : null,
  };
}

/** Why Argus can't read a link as a Figma design, or null when it can. */
export function figmaUrlProblem(url: string): string | null {
  const trimmed = url.trim();
  const ref = parseFigmaUrl(trimmed);
  if (ref) {
    return ref.nodeId && !NODE_ID.test(ref.nodeId)
      ? `"${trimmed}" has a node-id Argus can't read ("${ref.nodeId.replaceAll(":", "-")}"): Figma node ids look like 12-34. Copy the link again from Figma.`
      : null;
  }
  const figma = FIGMA_URL.exec(trimmed);
  if (!figma) {
    return `"${trimmed}" isn't a figma.com link. Pass a Figma design link (figma.com/design/<file>/<name>?node-id=12-34).`;
  }
  const kind = OTHER_KINDS[(figma[1] ?? "").toLowerCase()];

  return kind
    ? `"${trimmed}" is ${kind}, not a Figma design file: Argus only reads design files (figma.com/design/…).`
    : `"${trimmed}" isn't a link to a Figma design file. Pass a link like figma.com/design/<file>/<name>?node-id=12-34.`;
}

/** The link's file and node; throws the reason when it isn't a readable design link. */
export function requireFigmaRef(url: string): FigmaRef {
  const problem = figmaUrlProblem(url);
  const ref = parseFigmaUrl(url);
  if (problem || !ref) {
    throw problem ?? `"${url}" isn't a Figma design link.`;
  }

  return ref;
}

/** The same link pointed at another node. */
export function withNodeId(url: string, nodeId: string): string {
  requireFigmaRef(url);
  const parsed = new URL(url.trim());
  parsed.searchParams.set("node-id", nodeId.trim().replaceAll(":", "-"));

  return parsed.toString();
}
