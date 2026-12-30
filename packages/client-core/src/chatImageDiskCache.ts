/**
 * The browser's persistent half of `ChatImageCache`: image bytes in Cache
 * Storage keyed by sha256, least recently used dropped past a byte budget.
 * The index (size and last use per sha) lives in `localStorage`.
 */

import {
  CHAT_IMAGE_DISK_BUDGET,
  type PersistentImageStore,
} from "./chatImages";

/** A key Cache Storage accepts; never fetched. */
const KEY_ORIGIN = "https://chat-image.argus.invalid/";
const INDEX_KEY = "argus.chatImages.index";

interface IndexEntry {
  size: number;
  at: number;
}

/** The slice of the browser's `CacheStorage` used here (the host builds without DOM types). */
export interface ImageCacheStorage {
  open: (name: string) => Promise<{
    match: (key: string) => Promise<Response | undefined>;
    put: (key: string, response: Response) => Promise<void>;
    delete: (key: string) => Promise<boolean>;
  }>;
}

/** Index of what's stored; `localStorage` when there is one. */
export interface DiskIndexStorage {
  read: () => string | null;
  write: (value: string) => void;
}

function localIndex(): DiskIndexStorage | null {
  try {
    const ls = globalThis.localStorage;
    if (!ls) {
      return null;
    }

    return {
      read: () => ls.getItem(INDEX_KEY),
      write: (value) => ls.setItem(INDEX_KEY, value),
    };
  } catch {
    return null;
  }
}

/** `null` where Cache Storage doesn't exist (tests, insecure origins). */
export function cacheStorageImageStore(
  budgetBytes = CHAT_IMAGE_DISK_BUDGET,
  storage: ImageCacheStorage | undefined = (
    globalThis as { caches?: ImageCacheStorage }
  ).caches,
  indexStorage: DiskIndexStorage | null = localIndex(),
): PersistentImageStore | null {
  if (!storage) {
    return null;
  }
  const cacheName = "argus-chat-images";
  const index = new Map<string, IndexEntry>(readIndex(indexStorage));
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    if (!indexStorage || saveTimer) {
      return;
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        indexStorage.write(JSON.stringify([...index]));
      } catch {
        // Quota: the index is rebuilt as images are fetched again.
      }
    }, 1000);
  };
  const open = () => storage.open(cacheName);

  return {
    get: async (sha256) => {
      const res = await (await open()).match(KEY_ORIGIN + sha256);
      if (!res) {
        index.delete(sha256);

        return null;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      index.set(sha256, { size: bytes.length, at: Date.now() });
      save();

      return {
        bytes,
        mediaType:
          res.headers.get("content-type") ?? "application/octet-stream",
      };
    },
    put: async (sha256, bytes, mediaType) => {
      if (bytes.length > budgetBytes) {
        return;
      }
      const cache = await open();
      await cache.put(
        KEY_ORIGIN + sha256,
        new Response(bytes as Uint8Array<ArrayBuffer>, {
          headers: { "content-type": mediaType },
        }),
      );
      index.set(sha256, { size: bytes.length, at: Date.now() });
      let total = 0;
      for (const e of index.values()) {
        total += e.size;
      }
      const oldest = [...index].sort((a, b) => a[1].at - b[1].at);
      for (const [sha, e] of oldest) {
        if (total <= budgetBytes) {
          break;
        }
        if (sha === sha256) {
          continue;
        }
        index.delete(sha);
        total -= e.size;
        await cache.delete(KEY_ORIGIN + sha);
      }
      save();
    },
  };
}

function readIndex(storage: DiskIndexStorage | null): [string, IndexEntry][] {
  try {
    const raw = storage?.read();
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed) ? (parsed as [string, IndexEntry][]) : [];
  } catch {
    return [];
  }
}
