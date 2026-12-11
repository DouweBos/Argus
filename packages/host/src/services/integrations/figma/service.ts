/**
 * Figma calls behind Argus's own token. Rendered frames are cached: a session
 * shows the same frame in its chip, its Design view and its agent's context.
 */

import type { ContainerTarget, FrameTarget } from "./resolve";
import type {
  DesignRef,
  FigmaFrame,
  FigmaFrameDetails,
} from "@argus/remote-protocol";
import { loadIntegration, readSecret } from "../credentials";
import { freshAccessToken, parseTokens } from "../oauth";
import { credentialRejected } from "../service";
import { FigmaApi, FigmaAuthError, type TrimmedNode } from "./client";
import { flattenLayers } from "./layers";
import { parseFigmaUrl, requireFigmaRef, type FigmaRef } from "./refs";

const FRAME_CACHE_LIMIT = 30;
const frameCache = new Map<string, FigmaFrame>();

export function figmaApi(): FigmaApi | null {
  const entry = loadIntegration("figma");
  if (!entry || entry.needsReauth) {
    return null;
  }
  const secret = readSecret("figma");
  if (!secret) {
    return null;
  }
  if (entry.method === "key") {
    return new FigmaApi(secret);
  }
  const tokens = parseTokens(secret);

  return tokens ? new FigmaApi(tokens.accessToken, "oauth") : null;
}

/** Like {@link figmaApi}, but refreshes a browser sign-in's token first. */
async function freshFigmaApi(): Promise<FigmaApi | null> {
  const entry = loadIntegration("figma");
  if (entry?.method !== "oauth" || entry.needsReauth) {
    return figmaApi();
  }
  const token = await freshAccessToken("figma");
  if (!token) {
    credentialRejected("figma");

    return null;
  }

  return new FigmaApi(token, "oauth");
}

export async function withFigma<T>(
  fn: (api: FigmaApi) => Promise<T>,
): Promise<T> {
  const api = await freshFigmaApi();
  if (!api) {
    throw "Figma isn't connected. Connect it in Settings → Integrations.";
  }
  try {
    return await fn(api);
  } catch (err) {
    if (err instanceof FigmaAuthError) {
      throw credentialRejected("figma");
    }
    throw err instanceof Error ? err.message : err;
  }
}

function cacheKey(fileKey: string, nodeId: string | null): string {
  return `${fileKey}:${nodeId ?? ""}`;
}

/** A frame already rendered this run, without touching the network. */
export function cachedFigmaFrame(url: string): FigmaFrame | null {
  const ref = parseFigmaUrl(url);

  return ref
    ? (frameCache.get(cacheKey(ref.fileKey, ref.nodeId)) ?? null)
    : null;
}

/** The rendered frame, or null for a link that isn't Figma's; throws why it can't render. */
export function figmaFrame(url: string): Promise<FigmaFrame | null> {
  const ref = parseFigmaUrl(url);

  return ref ? renderFrame(requireFigmaRef(url)) : Promise.resolve(null);
}

function renderFrame(ref: FigmaRef, target?: FrameTarget): Promise<FigmaFrame> {
  const key = cacheKey(ref.fileKey, ref.nodeId);
  const cached = frameCache.get(key);
  if (cached) {
    return Promise.resolve(cached);
  }

  return withFigma(async (api) => {
    const frame = target
      ? await api.render(ref.fileKey, target)
      : await api.frame(ref.fileKey, ref.nodeId);
    frameCache.set(key, frame);
    if (frameCache.size > FRAME_CACHE_LIMIT) {
      frameCache.delete(frameCache.keys().next().value as string);
    }

    return frame;
  });
}

/** The link Figma opens for a node. */
export function figmaNodeUrl(fileKey: string, nodeId: string): string {
  return `https://www.figma.com/design/${fileKey}/?node-id=${nodeId.replace(/:/g, "-")}`;
}

/** A link resolved to a named design reference, or null when it isn't Figma's. */
export async function figmaDesignRef(url: string): Promise<DesignRef | null> {
  const ref = parseFigmaUrl(url);
  if (!ref) {
    return null;
  }
  // A page or section link still makes a reference; it just has no frame name.
  const [frame, outline] = await Promise.all([
    figmaFrame(url).catch(() => null),
    withFigma((api) => api.outline(ref.fileKey)).catch(() => null),
  ]);

  return {
    url: url.trim(),
    fileKey: ref.fileKey,
    nodeId: ref.nodeId,
    name: frame?.name ?? "Figma frame",
    version: outline?.version ?? null,
  };
}

/** Everything the design viewer shows: frame, layers, comments, the file around it. */
export async function figmaFrameDetails(
  url: string,
): Promise<FigmaFrameDetails | null> {
  const ref = parseFigmaUrl(url);
  if (!ref) {
    return null;
  }
  const frame = await figmaFrame(url);
  if (!frame) {
    return null;
  }

  return withFigma(async (api) => {
    const [node, comments, outline] = await Promise.all([
      api.node(ref.fileKey, ref.nodeId),
      api.comments(ref.fileKey, ref.nodeId).catch(() => []),
      api.outline(ref.fileKey),
    ]);

    return {
      ref: {
        url: url.trim(),
        fileKey: ref.fileKey,
        nodeId: ref.nodeId ?? node?.id ?? null,
        name: frame.name,
        version: outline.version,
      },
      frame,
      layers: node ? flattenLayers(node) : [],
      comments,
      file: {
        name: outline.name,
        version: outline.version,
        lastModified: outline.lastModified,
      },
      pages: outline.pages.map((page) => ({
        name: page.name,
        frames: page.frames.map((f) => ({
          name: f.name,
          url: figmaNodeUrl(ref.fileKey, f.id),
        })),
      })),
    };
  });
}

export interface FigmaDesignContext {
  frame: FigmaFrame;
  node: TrimmedNode | null;
  comments: { author: string; body: string }[];
}

/** What an agent builds from: the picture, the structure, and the designer's notes. */
export async function figmaDesignContext(
  url: string,
): Promise<FigmaDesignContext | null> {
  return parseFigmaUrl(url) ? designContext(requireFigmaRef(url)) : null;
}

/**
 * `figma_get_frame`: the frame's context, or the frames on a page or in a
 * section the link points at. Throws why for anything else.
 */
export async function figmaFrameOrListing(
  url: string,
): Promise<ContainerTarget | FigmaDesignContext> {
  const ref = requireFigmaRef(url);
  if (frameCache.has(cacheKey(ref.fileKey, ref.nodeId))) {
    return designContext(ref);
  }
  const target = await withFigma((api) => api.target(ref.fileKey, ref.nodeId));

  return target.kind === "container" ? target : designContext(ref, target);
}

async function designContext(
  ref: FigmaRef,
  target?: FrameTarget,
): Promise<FigmaDesignContext> {
  const frame = await renderFrame(ref, target);
  const [node, comments] = await withFigma((api) =>
    Promise.all([
      api.node(ref.fileKey, target?.id ?? ref.nodeId),
      api.comments(ref.fileKey, ref.nodeId).catch(() => []),
    ]),
  );

  return { frame, node, comments };
}
