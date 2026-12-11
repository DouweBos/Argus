/**
 * Figma's REST API. Figma ships no client SDK — only OpenAPI types — and we
 * need four endpoints, so this is plain `fetch`.
 */

import type { IntegrationAccount } from "@argus/remote-protocol";
import {
  containerMessage,
  containerTarget,
  type FigmaTarget,
  firstFrame,
  type FrameTarget,
  frameAncestor,
  frameTarget,
  FRAME_TYPES,
  isContainer,
  notFoundMessage,
  type ResolveNode,
  unsupportedTypeMessage,
} from "./resolve";

const API = "https://api.figma.com/v1";
const MAX_NODE_DEPTH = 6;
const MAX_CHILDREN = 60;

/** The token was rejected — the caller flags the integration for reauth. */
export class FigmaAuthError extends Error {}

/** A failed Figma request, worded for the agent or person reading it. */
export function figmaHttpError(
  status: number,
  body: string,
  path: string,
  retryAfter: string | null,
): Error {
  const fileKey = /^\/(?:files|images)\/([^/?]+)/.exec(path)?.[1];
  const file = fileKey ? `file ${fileKey}` : "that file";
  // Figma answers a dead token with 403 too; only its message tells them apart.
  if (status === 401 || (status === 403 && /token/i.test(body))) {
    return new FigmaAuthError(`Figma rejected the token (HTTP ${status}).`);
  }
  if (status === 403) {
    return new Error(
      `No access to Figma ${file} (HTTP 403): the Figma account connected to Argus can't open it. Ask the owner to share it with that account, or reconnect Figma in Settings → Integrations with one that can.`,
    );
  }
  if (status === 404) {
    return new Error(
      `Figma has no ${file} (HTTP 404): the file key in the link is wrong or the file was deleted.`,
    );
  }
  if (status === 429) {
    const wait = retryAfter
      ? ` Retry after ${retryAfter} seconds.`
      : " Wait a minute and retry.";

    return new Error(`Figma is rate-limiting requests (HTTP 429).${wait}`);
  }
  const detail = body ? ` — ${body.slice(0, 200)}` : "";

  return new Error(
    status >= 500
      ? `Figma's API failed (HTTP ${status}). It's on Figma's side; retry shortly.${detail}`
      : `Figma's API refused the request (HTTP ${status})${detail}`,
  );
}

export interface FigmaFrame {
  name: string;
  /** PNG, base64. */
  image: string;
  width: number;
  height: number;
}

/** A node trimmed to what an agent needs to build it: layout, type, colors, text. */
export interface TrimmedNode {
  id: string;
  name: string;
  type: string;
  size?: { w: number; h: number };
  /** Top-left relative to the trimmed root. */
  at?: { x: number; y: number };
  layout?: Record<string, unknown>;
  fills?: unknown;
  strokes?: unknown;
  cornerRadius?: number;
  text?: string;
  style?: Record<string, unknown>;
  children?: TrimmedNode[];
}

interface RawNode {
  id: string;
  name: string;
  type: string;
  absoluteBoundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  layoutMode?: string;
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  primaryAxisAlignItems?: string;
  counterAxisAlignItems?: string;
  fills?: unknown[];
  strokes?: unknown[];
  cornerRadius?: number;
  characters?: string;
  style?: Record<string, unknown>;
  visible?: boolean;
  children?: RawNode[];
}

export function trimNode(
  node: RawNode,
  depth = 0,
  origin = node.absoluteBoundingBox,
): TrimmedNode {
  const trimmed: TrimmedNode = {
    id: node.id,
    name: node.name,
    type: node.type,
  };
  const box = node.absoluteBoundingBox;
  if (box) {
    trimmed.size = { w: Math.round(box.width), h: Math.round(box.height) };
    if (origin) {
      trimmed.at = {
        x: Math.round(box.x - origin.x),
        y: Math.round(box.y - origin.y),
      };
    }
  }
  if (node.layoutMode && node.layoutMode !== "NONE") {
    trimmed.layout = {
      mode: node.layoutMode,
      gap: node.itemSpacing,
      padding: [
        node.paddingTop,
        node.paddingRight,
        node.paddingBottom,
        node.paddingLeft,
      ],
      align: [node.primaryAxisAlignItems, node.counterAxisAlignItems],
    };
  }
  if (node.fills?.length) {
    trimmed.fills = node.fills;
  }
  if (node.strokes?.length) {
    trimmed.strokes = node.strokes;
  }
  if (node.cornerRadius) {
    trimmed.cornerRadius = node.cornerRadius;
  }
  if (node.characters) {
    trimmed.text = node.characters;
    if (node.style) {
      const {
        fontFamily,
        fontWeight,
        fontSize,
        lineHeightPx,
        letterSpacing,
        textAlignHorizontal,
      } = node.style;
      trimmed.style = {
        fontFamily,
        fontWeight,
        fontSize,
        lineHeightPx,
        letterSpacing,
        textAlignHorizontal,
      };
    }
  }
  const visible = (node.children ?? []).filter((c) => c.visible !== false);
  if (visible.length > 0 && depth < MAX_NODE_DEPTH) {
    trimmed.children = visible
      .slice(0, MAX_CHILDREN)
      .map((c) => trimNode(c, depth + 1, origin));
  }

  return trimmed;
}

export interface FigmaFileOutline {
  name: string;
  version: string;
  lastModified: number;
  pages: { name: string; frames: { id: string; name: string }[] }[];
}

export class FigmaApi {
  /** A personal access token, or an OAuth access token sent as a bearer. */
  constructor(
    private readonly token: string,
    private readonly method: "key" | "oauth" = "key",
  ) {}

  private async get<T>(pathAndQuery: string): Promise<T> {
    const res = await fetch(`${API}${pathAndQuery}`, {
      headers:
        this.method === "oauth"
          ? { authorization: `Bearer ${this.token}` }
          : { "x-figma-token": this.token },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw figmaHttpError(
        res.status,
        body,
        pathAndQuery,
        res.headers.get("retry-after"),
      );
    }

    return (await res.json()) as T;
  }

  async account(): Promise<IntegrationAccount> {
    const me = await this.get<{ handle: string; email?: string }>("/me");

    return { name: me.handle, email: me.email ?? null, workspace: null };
  }

  /** The file's first frame stands in when the link names no node. */
  private async resolveNode(
    fileKey: string,
    nodeId: string | null,
  ): Promise<string> {
    return nodeId ?? (await this.firstFrame(fileKey)).id;
  }

  private async firstFrame(fileKey: string): Promise<ResolveNode> {
    const file = await this.get<{ document: { children: ResolveNode[] } }>(
      `/files/${fileKey}?depth=3`,
    );
    const first = firstFrame(file.document.children);
    if (!first) {
      throw new Error(
        `Figma file ${fileKey} has no frames on any page. Link a frame instead.`,
      );
    }

    return first;
  }

  /** What the node is: a frame to render, or a page/section to list. Throws why otherwise. */
  async target(fileKey: string, nodeId: string | null): Promise<FigmaTarget> {
    if (!nodeId) {
      return frameTarget(await this.firstFrame(fileKey));
    }
    const doc = await this.nodeDoc(fileKey, nodeId, 1);
    if (FRAME_TYPES.has(doc.type)) {
      return frameTarget(doc);
    }
    if (isContainer(doc.type)) {
      // Two levels reach the frames inside a page's sections without their layers.
      return containerTarget(await this.nodeDoc(fileKey, nodeId, 2));
    }
    const ancestor = await this.frameAncestor(fileKey, nodeId).catch(
      () => null,
    );
    throw new Error(unsupportedTypeMessage(doc, ancestor));
  }

  private async nodeDoc(
    fileKey: string,
    nodeId: string,
    depth: number,
  ): Promise<ResolveNode> {
    const data = await this.get<{
      nodes: Record<string, { document: ResolveNode } | null>;
    }>(
      `/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}&depth=${depth}`,
    );
    const doc = data.nodes[nodeId]?.document;
    if (!doc) {
      throw new Error(notFoundMessage(fileKey, nodeId));
    }

    return doc;
  }

  /** `ids` trims the file to the path from the root to the node. */
  private async frameAncestor(
    fileKey: string,
    nodeId: string,
  ): Promise<ResolveNode | null> {
    const file = await this.get<{ document: ResolveNode }>(
      `/files/${fileKey}?ids=${encodeURIComponent(nodeId)}`,
    );

    return frameAncestor(file.document, nodeId);
  }

  async node(
    fileKey: string,
    nodeId: string | null,
  ): Promise<TrimmedNode | null> {
    const id = await this.resolveNode(fileKey, nodeId);
    const data = await this.get<{
      nodes: Record<string, { document: RawNode } | null>;
    }>(`/files/${fileKey}/nodes?ids=${encodeURIComponent(id)}`);
    const doc = data.nodes[id]?.document;

    return doc ? trimNode(doc) : null;
  }

  /** Renders the node; throws why when it isn't a single frame. */
  async frame(
    fileKey: string,
    nodeId: string | null,
    scale = 2,
  ): Promise<FigmaFrame> {
    const target = await this.target(fileKey, nodeId);
    if (target.kind === "container") {
      throw new Error(containerMessage(target));
    }

    return this.render(fileKey, target, scale);
  }

  async render(
    fileKey: string,
    target: FrameTarget,
    scale = 2,
  ): Promise<FigmaFrame> {
    const images = await this.get<{ images: Record<string, string | null> }>(
      `/images/${fileKey}?ids=${encodeURIComponent(target.id)}&format=png&scale=${scale}&use_absolute_bounds=true`,
    );
    const imageUrl = images.images[target.id];
    if (!imageUrl) {
      throw new Error(
        `Figma rendered nothing for node ${target.id} ("${target.name}"): it's empty or hidden.`,
      );
    }
    const res = await fetch(imageUrl, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
      throw new Error(
        `Figma: the rendered frame didn't download (HTTP ${res.status}).`,
      );
    }

    return {
      name: target.name,
      image: Buffer.from(await res.arrayBuffer()).toString("base64"),
      width: target.width,
      height: target.height,
    };
  }

  /** Open comments pinned to the node, oldest first. */
  async comments(
    fileKey: string,
    nodeId: string | null,
  ): Promise<{ author: string; body: string }[]> {
    const data = await this.get<{
      comments: {
        message: string;
        resolved_at: string | null;
        user: { handle: string };
        client_meta?: { node_id?: string } | null;
        created_at: string;
      }[];
    }>(`/files/${fileKey}/comments`);

    return data.comments
      .filter(
        (c) => !c.resolved_at && (!nodeId || c.client_meta?.node_id === nodeId),
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((c) => ({ author: c.user.handle, body: c.message }));
  }

  /** File name, version, and each page's top-level frames. */
  async outline(fileKey: string): Promise<FigmaFileOutline> {
    const file = await this.get<{
      name: string;
      version: string;
      lastModified: string;
      document: {
        children: {
          name: string;
          children?: { id: string; name: string; type: string }[];
        }[];
      };
    }>(`/files/${fileKey}?depth=2`);

    return {
      name: file.name,
      version: file.version,
      lastModified: Date.parse(file.lastModified),
      pages: file.document.children.map((page) => ({
        name: page.name,
        frames: (page.children ?? [])
          .filter((c) =>
            ["FRAME", "COMPONENT", "COMPONENT_SET", "SECTION"].includes(c.type),
          )
          .map((c) => ({ id: c.id, name: c.name })),
      })),
    };
  }

  /** Download URLs for rendering nodes, keyed by node id (missing ones are left out). */
  async exportUrls(
    fileKey: string,
    ids: string[],
    format: "png" | "svg",
    scale = 3,
  ): Promise<Record<string, string>> {
    if (ids.length === 0) {
      return {};
    }
    const scaleParam = format === "png" ? `&scale=${scale}` : "";
    const data = await this.get<{ images: Record<string, string | null> }>(
      `/images/${fileKey}?ids=${encodeURIComponent(ids.join(","))}&format=${format}${scaleParam}`,
    );

    return Object.fromEntries(
      Object.entries(data.images).filter((e): e is [string, string] =>
        Boolean(e[1]),
      ),
    );
  }
}
