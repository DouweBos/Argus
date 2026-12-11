/**
 * What a Figma node id points at: a frame Argus renders, a page or section
 * whose frames it lists, or a node it can't use, each with a reason.
 */

/** Node types Argus renders and reads as one frame. */
export const FRAME_TYPES = new Set([
  "FRAME",
  "COMPONENT",
  "COMPONENT_SET",
  "INSTANCE",
]);
const CONTAINER_TYPES = new Set(["CANVAS", "SECTION"]);

/** Frames listed for a page or section; the rest are counted. */
export const MAX_LISTED_FRAMES = 60;

export interface ResolveNode {
  id: string;
  name: string;
  type: string;
  absoluteBoundingBox?: { width: number; height: number } | null;
  children?: ResolveNode[];
}

export interface FrameTarget {
  kind: "frame";
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
}

export interface ListedFrame {
  id: string;
  name: string;
  /** FRAME, COMPONENT, …, or SECTION for a section too deep to open here. */
  type: string;
  width: number | null;
  height: number | null;
  /** The section it sits in; null when it sits on the page itself. */
  section: string | null;
}

export interface ContainerTarget {
  kind: "container";
  id: string;
  name: string;
  type: "CANVAS" | "SECTION";
  frames: ListedFrame[];
  /** Frames found, including those left out of {@link frames}. */
  total: number;
}

export type FigmaTarget = ContainerTarget | FrameTarget;

export function isContainer(type: string): type is "CANVAS" | "SECTION" {
  return CONTAINER_TYPES.has(type);
}

function size(node: ResolveNode): { width: number; height: number } {
  return {
    width: Math.round(node.absoluteBoundingBox?.width ?? 0),
    height: Math.round(node.absoluteBoundingBox?.height ?? 0),
  };
}

export function frameTarget(node: ResolveNode): FrameTarget {
  return {
    kind: "frame",
    id: node.id,
    name: node.name,
    type: node.type,
    ...size(node),
  };
}

/** The frames on a page or in a section, sections opened as deep as the fetch reached. */
export function containerTarget(node: ResolveNode): ContainerTarget {
  const found: ListedFrame[] = [];
  const walk = (children: ResolveNode[], section: string | null) => {
    for (const child of children) {
      if (child.type === "SECTION" && child.children) {
        walk(child.children, child.name);
      } else if (FRAME_TYPES.has(child.type) || child.type === "SECTION") {
        const box = child.absoluteBoundingBox;
        found.push({
          id: child.id,
          name: child.name,
          type: child.type,
          width: box ? Math.round(box.width) : null,
          height: box ? Math.round(box.height) : null,
          section,
        });
      }
    }
  };
  walk(node.children ?? [], node.type === "SECTION" ? node.name : null);

  return {
    kind: "container",
    id: node.id,
    name: node.name,
    type: node.type as "CANVAS" | "SECTION",
    frames: found.slice(0, MAX_LISTED_FRAMES),
    total: found.length,
  };
}

/** The first frame of a file's first page that has one, looking inside sections. */
export function firstFrame(pages: ResolveNode[]): ResolveNode | null {
  const search = (nodes: ResolveNode[]): ResolveNode | null => {
    for (const node of nodes) {
      if (FRAME_TYPES.has(node.type)) {
        return node;
      }
      if (node.type === "SECTION") {
        const inner = search(node.children ?? []);
        if (inner) {
          return inner;
        }
      }
    }

    return null;
  };
  for (const page of pages) {
    const found = search(page.children ?? []);
    if (found) {
      return found;
    }
  }

  return null;
}

/** The nearest frame-like node above `id` in a tree that holds the path to it. */
export function frameAncestor(
  root: ResolveNode,
  id: string,
): ResolveNode | null {
  const path: ResolveNode[] = [];
  const find = (node: ResolveNode): boolean => {
    if (node.id === id) {
      return true;
    }
    path.push(node);
    if ((node.children ?? []).some(find)) {
      return true;
    }
    path.pop();

    return false;
  };
  if (!find(root)) {
    return null;
  }

  return path.reverse().find((n) => FRAME_TYPES.has(n.type)) ?? null;
}

export function notFoundMessage(fileKey: string, nodeId: string): string {
  return `Node ${nodeId} isn't in Figma file ${fileKey}: the node was deleted or the link's node-id is wrong. Copy the link again from Figma (right-click the frame → Copy link to selection).`;
}

export function unsupportedTypeMessage(
  node: { id: string; name: string; type: string },
  ancestor: { id: string; name: string; type: string } | null,
): string {
  const base = `Node ${node.id} ("${node.name}") is a ${node.type}, not a frame: Argus reads FRAME, COMPONENT, COMPONENT_SET and INSTANCE nodes, and lists the frames on a page or in a section.`;

  return ancestor
    ? `${base} Its nearest frame is ${ancestor.id} ("${ancestor.name}", ${ancestor.type}): pass that node id instead.`
    : `${base} It isn't inside a frame; link a frame instead.`;
}

/** Thrown for a page or section where a single frame is needed (render, compare, export). */
export function containerMessage(target: ContainerTarget): string {
  const what = target.type === "CANVAS" ? "a page" : "a section";
  const sample = target.frames
    .slice(0, 5)
    .map((f) => `${f.id} ("${f.name}")`)
    .join(", ");

  return `Node ${target.id} ("${target.name}") is ${what} (${target.type}) with ${target.total} frames, not a single frame. Pass one of its frames' node ids${sample ? `, e.g. ${sample}` : ""}; figma_get_frame on the page lists them all.`;
}

/** The listing `figma_get_frame` returns for a page or section link. */
export function containerText(target: ContainerTarget): string {
  const what = target.type === "CANVAS" ? "page" : "section";
  const lines = [
    `# "${target.name}" is a ${what} (${target.type} ${target.id}), not a frame`,
    "",
    target.total === 0
      ? `It holds no frames.`
      : `It holds ${target.total} frames. Call figma_get_frame again with the same url and one of these as \`node_id\` (or a link with ?node-id=<id>, ":" as "-") to get that frame.`,
  ];
  const groups = new Map<string | null, ListedFrame[]>();
  for (const frame of target.frames) {
    groups.set(frame.section, [...(groups.get(frame.section) ?? []), frame]);
  }
  for (const [section, frames] of groups) {
    lines.push(
      "",
      section === null ? "## On the page" : `## Section: ${section}`,
    );
    for (const f of frames) {
      const dims = f.width !== null ? ` — ${f.width}×${f.height}` : "";
      const kind = f.type === "FRAME" ? "" : ` (${f.type})`;
      lines.push(`- ${f.id} ${f.name}${kind}${dims}`);
    }
  }
  const omitted = target.total - target.frames.length;
  if (omitted > 0) {
    lines.push("", `${omitted} more frames not listed.`);
  }

  return lines.join("\n");
}

export type FigmaOutcome =
  | "api_error"
  | "bad_url"
  | "frame"
  | "no_access"
  | "not_found"
  | "other"
  | "page"
  | "rate_limited"
  | "section"
  | "unsupported_type";

const FAILURES: [RegExp, FigmaOutcome][] = [
  [
    /isn't a figma\.com link|not a Figma design file|isn't a link to a Figma design|node-id Argus can't read/,
    "bad_url",
  ],
  [
    /isn't in Figma file|^Figma has no file|has no frames on any page/,
    "not_found",
  ],
  [
    /^No access to Figma|rejected the (token|saved credential)|isn't connected/,
    "no_access",
  ],
  [/, not a frame:|not a single frame/, "unsupported_type"],
  [/HTTP 429/, "rate_limited"],
  [/HTTP \d{3}/, "api_error"],
];

/** Which failure a thrown Figma message reports, for telemetry. */
export function figmaFailure(message: string): FigmaOutcome {
  return FAILURES.find(([re]) => re.test(message))?.[1] ?? "other";
}
