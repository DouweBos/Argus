/**
 * `registry.json`, cached at `$ARGUS_HOME/acp-registry.json`: served from the
 * cache while a refresh runs in the background, and from the cache alone when
 * the network is down.
 */

import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../../lib/argusHome";
import { ACP_REGISTRY_URL, parseRegistry, type RegistryAgent } from "./schema";

/** Older than this, a read also revalidates. */
const FRESH_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;

export interface RegistrySnapshot {
  agents: RegistryAgent[];
  fetchedAt: number;
  /** The last refresh failed, so this is the cached copy. */
  offline: boolean;
}

interface CacheFile {
  fetchedAt: number;
  body: unknown;
}

let memory: RegistrySnapshot | null = null;
let inflight: Promise<RegistrySnapshot> | null = null;

function cachePath(): string {
  return path.join(argusHomeDir(), "acp-registry.json");
}

function readCache(): RegistrySnapshot | null {
  if (memory) {
    return memory;
  }
  try {
    const file = JSON.parse(fs.readFileSync(cachePath(), "utf8")) as CacheFile;
    memory = {
      agents: parseRegistry(file.body),
      fetchedAt: file.fetchedAt,
      offline: false,
    };

    return memory;
  } catch {
    return null;
  }
}

async function fetchFresh(fetcher: typeof fetch): Promise<RegistrySnapshot> {
  const res = await fetcher(ACP_REGISTRY_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw `The ACP Registry answered ${res.status}`;
  }
  const body = (await res.json()) as unknown;
  const agents = parseRegistry(body);
  const fetchedAt = Date.now();
  fs.mkdirSync(argusHomeDir(), { recursive: true });
  fs.writeFileSync(cachePath(), JSON.stringify({ fetchedAt, body }));
  memory = { agents, fetchedAt, offline: false };

  return memory;
}

function revalidate(fetcher: typeof fetch): Promise<RegistrySnapshot> {
  inflight ??= fetchFresh(fetcher).finally(() => {
    inflight = null;
  });

  return inflight;
}

/** `refresh` waits for the network instead of answering from a fresh cache. */
export async function loadRegistry(
  opts: { refresh?: boolean; fetcher?: typeof fetch; now?: number } = {},
): Promise<RegistrySnapshot> {
  const fetcher = opts.fetcher ?? fetch;
  const cached = readCache();
  if (cached && !opts.refresh) {
    if ((opts.now ?? Date.now()) - cached.fetchedAt > FRESH_MS) {
      revalidate(fetcher).catch((e) =>
        warn("[acp-registry] background refresh failed:", e),
      );
    }

    return cached;
  }
  try {
    return await revalidate(fetcher);
  } catch (e) {
    if (cached) {
      warn("[acp-registry] refresh failed, using the cached list:", e);

      return { ...cached, offline: true };
    }
    throw typeof e === "string"
      ? e
      : "Couldn't reach the ACP Registry. Check your connection and try again.";
  }
}

/** Tests only: forget the in-memory copy so the next read hits disk. */
export function resetRegistryCache(): void {
  memory = null;
  inflight = null;
}
