/**
 * Chat images fetched on demand and cached by sha256: the TS counterpart of
 * ArgusCore's `ChatImageCache`. Transcripts carry only a reference; a view asks
 * for an image when it scrolls into view. Bounded in memory (LRU by bytes) and,
 * when the platform has one, in a persistent store. Images without a sha256
 * (an older computer) are fetched by id and kept in memory only.
 */

/** Whose blob store or transcript an image is read from. */
export type ChatImageScope =
  | { agentId: string }
  | { repoRoot: string; historyId: string };

/** A transcript image as the wire carries it (`RemoteImageRef`). */
export interface ChatImageRef {
  image_id: string;
  media_type: string;
  sha256?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

/** Why a fetch failed. `host` is the computer refusing it, which it counts itself. */
export type ChatImageFailure = "connection" | "decode" | "host" | "timeout";

export type ChatImageState =
  | { status: "failed"; reason: ChatImageFailure }
  | { status: "loaded"; url: string }
  | { status: "loading" };

/** One `agents.chat_image` answer. */
export interface ChatImageChunk {
  data: string;
  media_type: string;
  bytes: number;
  offset: number;
}

/** The calls the cache makes; the web client wires them to its transport. */
export interface ChatImageLoader {
  chunk: (
    scope: ChatImageScope,
    sha256: string,
    offset: number,
  ) => Promise<ChatImageChunk>;
  byId: (
    scope: ChatImageScope,
    imageId: string,
  ) => Promise<{ data: string; media_type: string }>;
}

/** Bytes kept across launches, keyed by sha256 (the browser's Cache Storage). */
export interface PersistentImageStore {
  get: (
    sha256: string,
  ) => Promise<{ bytes: Uint8Array; mediaType: string } | null>;
  put: (sha256: string, bytes: Uint8Array, mediaType: string) => Promise<void>;
}

/** How bytes become something an `<img>` shows; object URLs by default. */
export interface ImageUrlFactory {
  create: (bytes: Uint8Array, mediaType: string) => string;
  revoke: (url: string) => void;
}

export interface ChatImageFailureInfo {
  reason: Exclude<ChatImageFailure, "host">;
  /** It failed again after the user's Retry. */
  retry: boolean;
  bytes?: number;
}

export interface ChatImageCacheOptions {
  loader: ChatImageLoader;
  memoryBudgetBytes?: number;
  persistent?: PersistentImageStore | null;
  urls?: ImageUrlFactory;
  /** Failures the computer can't see (timeouts, a dropped connection, bad bytes). */
  onFailure?: (info: ChatImageFailureInfo) => void;
  /** Fetches in flight at once, so a long scroll doesn't flood the connection. */
  concurrency?: number;
}

export const CHAT_IMAGE_MEMORY_BUDGET = 64 * 1024 * 1024;
export const CHAT_IMAGE_DISK_BUDGET = 256 * 1024 * 1024;

const SHA256 = /^[0-9a-f]{64}$/;

function scopeKey(scope: ChatImageScope): string {
  return "agentId" in scope
    ? `agent:${scope.agentId}`
    : `chat:${scope.repoRoot}:${scope.historyId}`;
}

/** The cache key: the sha256 when there is one, else the scope and image id. */
export function chatImageKey(scope: ChatImageScope, ref: ChatImageRef): string {
  return ref.sha256 && SHA256.test(ref.sha256)
    ? `sha:${ref.sha256}`
    : `id:${scopeKey(scope)}:${ref.image_id}`;
}

export function decodeBase64(data: string): Uint8Array {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }

  return out;
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }

  return btoa(bin);
}

/** Data URLs where object URLs don't exist (tests, old runtimes). */
export function defaultImageUrls(): ImageUrlFactory {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    return {
      create: (bytes, mediaType) =>
        URL.createObjectURL(
          new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mediaType }),
        ),
      revoke: (url) => URL.revokeObjectURL(url),
    };
  }

  return dataUrls;
}

export const dataUrls: ImageUrlFactory = {
  create: (bytes, mediaType) =>
    `data:${mediaType};base64,${encodeBase64(bytes)}`,
  revoke: () => {},
};

class DecodeError extends Error {}

function failureOf(error: unknown): ChatImageFailure {
  if (error instanceof DecodeError) {
    return "decode";
  }
  const code =
    error && typeof error === "object" && "code" in error
      ? (error as { code: unknown }).code
      : null;
  if (code === "timeout") {
    return "timeout";
  }
  if (code === "offline" || code === "disconnected" || code === "closed") {
    return "connection";
  }

  return typeof code === "string" ? "host" : "decode";
}

interface MemoryEntry {
  url: string;
  size: number;
  /** Seeded from the device itself: never evicted while the chat holds it. */
  pinned: boolean;
}

interface Job {
  key: string;
  scope: ChatImageScope;
  ref: ChatImageRef;
  retry: boolean;
}

export class ChatImageCache {
  private readonly loader: ChatImageLoader;
  private readonly budget: number;
  private readonly persistent: PersistentImageStore | null;
  private readonly urls: ImageUrlFactory;
  private readonly onFailure?: (info: ChatImageFailureInfo) => void;
  private readonly concurrency: number;
  /** Insertion order is recency: the first entry is the least recently used. */
  private readonly memory = new Map<string, MemoryEntry>();
  private memoryBytes = 0;
  private readonly inflight = new Map<string, ChatImageState>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private readonly queue: Job[] = [];
  private running = 0;

  constructor(options: ChatImageCacheOptions) {
    this.loader = options.loader;
    this.budget = options.memoryBudgetBytes ?? CHAT_IMAGE_MEMORY_BUDGET;
    this.persistent = options.persistent ?? null;
    this.urls = options.urls ?? defaultImageUrls();
    this.onFailure = options.onFailure;
    this.concurrency = options.concurrency ?? 4;
  }

  /** What a view shows for this key; `undefined` until it's asked for. */
  state(key: string): ChatImageState | undefined {
    const entry = this.memory.get(key);
    if (entry) {
      return { status: "loaded", url: entry.url };
    }

    return this.inflight.get(key);
  }

  /** Fetch unless it's held, loading or failed (a failure waits for `retry`). */
  load(scope: ChatImageScope, ref: ChatImageRef): void {
    const key = chatImageKey(scope, ref);
    const entry = this.memory.get(key);
    if (entry) {
      this.touch(key, entry);

      return;
    }
    if (this.inflight.has(key)) {
      return;
    }
    this.start({ key, scope, ref, retry: false });
  }

  retry(scope: ChatImageScope, ref: ChatImageRef): void {
    const key = chatImageKey(scope, ref);
    if (this.memory.has(key) || this.inflight.get(key)?.status === "loading") {
      return;
    }
    this.start({ key, scope, ref, retry: true });
  }

  /** An image the device already has (a message being sent), shown without a fetch. */
  seed(scope: ChatImageScope, ref: ChatImageRef, data: string): void {
    const key = chatImageKey(scope, ref);
    if (this.memory.has(key)) {
      return;
    }
    const url = `data:${ref.media_type};base64,${data}`;
    this.memory.set(key, { url, size: data.length, pinned: true });
    this.notify(key);
  }

  subscribe(key: string, listener: () => void): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(listener);

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(key);
      }
    };
  }

  /** Drop everything held in memory (signing out, switching computers). */
  clear(): void {
    for (const entry of this.memory.values()) {
      this.urls.revoke(entry.url);
    }
    const keys = [...this.memory.keys(), ...this.inflight.keys()];
    this.memory.clear();
    this.inflight.clear();
    this.queue.length = 0;
    this.memoryBytes = 0;
    keys.forEach((k) => this.notify(k));
  }

  get heldBytes(): number {
    return this.memoryBytes;
  }

  private start(job: Job): void {
    this.inflight.set(job.key, { status: "loading" });
    this.notify(job.key);
    this.queue.push(job);
    this.pump();
  }

  private pump(): void {
    while (this.running < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift() as Job;
      this.running++;
      // `run` settles every failure itself.
      this.run(job)
        .finally(() => {
          this.running--;
          this.pump();
        })
        .catch(() => {});
    }
  }

  private async run(job: Job): Promise<void> {
    try {
      const { bytes, mediaType } = await this.fetch(job);
      if (this.inflight.get(job.key)?.status !== "loading") {
        return;
      }
      this.inflight.delete(job.key);
      this.insert(job.key, this.urls.create(bytes, mediaType), bytes.length);
    } catch (error) {
      if (this.inflight.get(job.key)?.status !== "loading") {
        return;
      }
      const reason = failureOf(error);
      this.inflight.set(job.key, { status: "failed", reason });
      this.notify(job.key);
      if (reason !== "host") {
        this.onFailure?.({ reason, retry: job.retry, bytes: job.ref.bytes });
      }
    }
  }

  private async fetch(
    job: Job,
  ): Promise<{ bytes: Uint8Array; mediaType: string }> {
    const sha = job.key.startsWith("sha:") ? job.key.slice(4) : null;
    if (!sha) {
      const { data, media_type } = await this.loader.byId(
        job.scope,
        job.ref.image_id,
      );

      return { bytes: decodeOrThrow(data), mediaType: media_type };
    }
    const stored = await this.persistent?.get(sha).catch(() => null);
    if (stored) {
      return stored;
    }
    const fetched = await this.fetchChunks(job.scope, sha);
    this.persistent?.put(sha, fetched.bytes, fetched.mediaType).catch(() => {});

    return fetched;
  }

  private async fetchChunks(
    scope: ChatImageScope,
    sha: string,
  ): Promise<{ bytes: Uint8Array; mediaType: string }> {
    let out: Uint8Array | null = null;
    let total = 0;
    let offset = 0;
    let mediaType = "";
    do {
      const chunk = await this.loader.chunk(scope, sha, offset);
      if (out === null) {
        total = chunk.bytes;
        mediaType = chunk.media_type;
        out = new Uint8Array(total);
      }
      const part = decodeOrThrow(chunk.data);
      if (
        chunk.offset !== offset ||
        chunk.bytes !== total ||
        offset + part.length > total ||
        (part.length === 0 && offset < total)
      ) {
        throw new DecodeError("chunk out of step");
      }
      out.set(part, offset);
      offset += part.length;
    } while (offset < total);

    return { bytes: out ?? new Uint8Array(0), mediaType };
  }

  private insert(key: string, url: string, size: number): void {
    this.memory.set(key, { url, size, pinned: false });
    this.memoryBytes += size;
    this.evict(key);
    this.notify(key);
  }

  private touch(key: string, entry: MemoryEntry): void {
    this.memory.delete(key);
    this.memory.set(key, entry);
  }

  /** Least recently used first, never the one just added. */
  private evict(keep: string): void {
    for (const [key, entry] of this.memory) {
      if (this.memoryBytes <= this.budget) {
        return;
      }
      if (key === keep || entry.pinned) {
        continue;
      }
      this.memory.delete(key);
      this.memoryBytes -= entry.size;
      this.urls.revoke(entry.url);
      this.notify(key);
    }
  }

  private notify(key: string): void {
    this.listeners.get(key)?.forEach((l) => l());
  }
}

function decodeOrThrow(data: string): Uint8Array {
  try {
    return decodeBase64(data);
  } catch {
    throw new DecodeError("not base64");
  }
}

/** Which size band an image falls in, for failure telemetry. */
export type ImageSizeBucket = "1_5mb" | "over_5mb" | "under_1mb" | "unknown";

export function imageSizeBucket(bytes: number | undefined): ImageSizeBucket {
  if (bytes == null) {
    return "unknown";
  }
  const mb = 1024 * 1024;
  if (bytes < mb) {
    return "under_1mb";
  }

  return bytes <= 5 * mb ? "1_5mb" : "over_5mb";
}
