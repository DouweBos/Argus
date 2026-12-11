/**
 * A session's design references as files in its worktree, so agents and
 * conductor's `assert-screenshot` can work from them like any other file.
 * Kept out of git through the repo's `info/exclude`.
 */

import type { DesignRef } from "@argus/remote-protocol";
import { DESIGN_DIR, designFileStem } from "@argus/remote-protocol";
import fs from "node:fs/promises";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { exportableNodes, flattenLayers } from "../integrations/figma/layers";
import { parseFigmaUrl, requireFigmaRef } from "../integrations/figma/refs";
import {
  figmaApi,
  figmaDesignContext,
  withFigma,
} from "../integrations/figma/service";
import { excludeFromGit } from "../session/gitExclude";

/** Renders at 3x: the scale of most current phones, so the files read crisp. */
const REFERENCE_SCALE = 3;

/** Every writer goes through here so nothing under it ever shows up as a change. */
async function designDir(worktree: string, sub = ""): Promise<string> {
  const dir = path.join(worktree, DESIGN_DIR, sub);
  await fs.mkdir(dir, { recursive: true });
  await excludeFromGit(worktree, `/${DESIGN_DIR}/`).catch((err: unknown) =>
    warn(`[design] couldn't keep ${DESIGN_DIR} out of git: ${String(err)}`),
  );

  return dir;
}

/** Writes `<stem>.png` and `<stem>.json` per reference. Best-effort per frame. */
export async function writeDesignFiles(
  worktree: string,
  refs: DesignRef[],
): Promise<void> {
  if (refs.length === 0 || !worktree || !figmaApi()) {
    return;
  }
  const dir = await designDir(worktree);
  await Promise.all(
    refs.map(async (ref) => {
      try {
        const stem = designFileStem(ref);
        const [rendered, context] = await Promise.all([
          withFigma((api) =>
            api.frame(ref.fileKey, ref.nodeId, REFERENCE_SCALE),
          ),
          figmaDesignContext(ref.url),
        ]);
        await fs.writeFile(
          path.join(dir, `${stem}.png`),
          Buffer.from(rendered.image, "base64"),
        );
        await fs.writeFile(
          path.join(dir, `${stem}.json`),
          JSON.stringify(
            {
              name: ref.name,
              url: ref.url,
              version: ref.version ?? null,
              size: rendered
                ? { width: rendered.width, height: rendered.height }
                : null,
              scale: REFERENCE_SCALE,
              comments: context?.comments ?? [],
              layers: context?.node ? flattenLayers(context.node) : [],
            },
            null,
            2,
          ),
        );
      } catch (err) {
        warn(
          `[design] couldn't write the reference for ${ref.name}: ${String(err)}`,
        );
      }
    }),
  );
}

/** Exports the frame's icons and small images into the worktree; returns their paths. */
export async function exportDesignAssets(
  worktree: string,
  url: string,
  format: "png" | "svg",
): Promise<string[]> {
  const ref = requireFigmaRef(url);
  const context = await figmaDesignContext(url);
  if (!context?.node) {
    throw `Figma returned no layers for node ${ref.nodeId ?? "(the file's first frame)"} in file ${ref.fileKey}.`;
  }
  const nodes = exportableNodes(context.node);
  const urls = await withFigma((api) =>
    api.exportUrls(
      ref.fileKey,
      nodes.map((n) => n.id),
      format,
    ),
  );
  const dir = await designDir(worktree, "assets");
  const written: string[] = [];
  for (const node of nodes) {
    const source = urls[node.id];
    if (!source) {
      continue;
    }
    const res = await fetch(source, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
      continue;
    }
    const name = `${
      node.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "asset"
    }-${node.id.replace(/[^0-9a-z]+/gi, "-")}.${format}`;
    const file = path.join(dir, name);
    await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
    written.push(path.relative(worktree, file));
  }

  return written;
}

/** Keeps the last comparison per frame next to the reference, for review. */
export async function saveComparison(
  worktree: string,
  url: string,
  result: { design: string; diff: string; screenshot: string },
): Promise<string> {
  const ref = parseFigmaUrl(url);
  const stem = designFileStem({
    url,
    fileKey: ref?.fileKey ?? "",
    nodeId: ref?.nodeId ?? null,
    name: "compare",
  });
  const dir = await designDir(worktree, "compare");
  await Promise.all([
    fs.writeFile(
      path.join(dir, `${stem}-screen.png`),
      Buffer.from(result.screenshot, "base64"),
    ),
    fs.writeFile(
      path.join(dir, `${stem}-diff.png`),
      Buffer.from(result.diff, "base64"),
    ),
  ]);

  return path.join(DESIGN_DIR, "compare", `${stem}-{screen,diff}.png`);
}
