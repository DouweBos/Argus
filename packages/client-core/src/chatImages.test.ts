import { describe, expect, it, vi } from "vitest";
import {
  ChatImageCache,
  type ChatImageChunk,
  type ChatImageLoader,
  type ChatImageRef,
  type ChatImageScope,
  type PersistentImageStore,
  chatImageKey,
  dataUrls,
  imageSizeBucket,
  localImageKey,
} from "./chatImages";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const SHA_C = "c".repeat(64);
const scope = { agentId: "agent-1" };

function b64(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes));
}

function ref(sha: string | undefined, bytes = 4, id = "img-1"): ChatImageRef {
  return { image_id: id, media_type: "image/png", sha256: sha, bytes };
}

/** Serves `blobs` in chunks of at most `chunkSize` bytes. */
function loader(
  blobs: Record<string, number[]>,
  chunkSize = 1024,
): ChatImageLoader & {
  chunk: ReturnType<typeof vi.fn>;
  byId: ReturnType<typeof vi.fn>;
} {
  return {
    chunk: vi.fn(
      async (_s, sha: string, offset: number): Promise<ChatImageChunk> => {
        const blob = blobs[sha];
        if (!blob) {
          throw Object.assign(new Error("no such image"), {
            code: "not_found",
          });
        }

        return {
          data: b64(blob.slice(offset, offset + chunkSize)),
          media_type: "image/png",
          bytes: blob.length,
          offset,
        };
      },
    ),
    byId: vi.fn(async () => ({ data: b64([9, 9]), media_type: "image/jpeg" })),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function urlOf(cache: ChatImageCache, key: string): string | undefined {
  const s = cache.state(key);

  return s?.status === "loaded" ? s.url : undefined;
}

describe("chatImageCache", () => {
  it("fetches the same sha once, across concurrent views and chats", async () => {
    const l = loader({ [SHA_A]: [1, 2, 3, 4] });
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    cache.load(scope, ref(SHA_A));
    cache.load({ repoRoot: "/r", historyId: "h" }, ref(SHA_A, 4, "other"));
    expect(cache.state(`sha:${SHA_A}`)).toEqual({ status: "loading" });
    await flush();
    cache.load(scope, ref(SHA_A));
    expect(l.chunk).toHaveBeenCalledTimes(1);
    expect(urlOf(cache, `sha:${SHA_A}`)).toBe(
      `data:image/png;base64,${b64([1, 2, 3, 4])}`,
    );
  });

  it("drops the least recently used past its budget and revokes its url", async () => {
    const revoke = vi.fn();
    let n = 0;
    const cache = new ChatImageCache({
      loader: loader({
        [SHA_A]: [1, 1, 1],
        [SHA_B]: [2, 2, 2],
        [SHA_C]: [3, 3, 3],
      }),
      memoryBudgetBytes: 6,
      urls: { create: () => `blob:${++n}`, revoke },
    });
    cache.load(scope, ref(SHA_A));
    cache.load(scope, ref(SHA_B));
    await flush();
    cache.load(scope, ref(SHA_A)); // A is now the most recent
    const evicted = vi.fn();
    cache.subscribe(`sha:${SHA_B}`, evicted);
    cache.load(scope, ref(SHA_C));
    await flush();
    expect(cache.state(`sha:${SHA_B}`)).toBeUndefined();
    expect(urlOf(cache, `sha:${SHA_A}`)).toBeDefined();
    expect(urlOf(cache, `sha:${SHA_C}`)).toBeDefined();
    expect(revoke).toHaveBeenCalledWith("blob:2");
    expect(evicted).toHaveBeenCalled();
    expect(cache.heldBytes).toBe(6);
  });

  it("falls back to the image id without a sha, keyed by scope", async () => {
    const l = loader({});
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    const legacy = ref(undefined, 0, "img-7");
    cache.load(scope, legacy);
    await flush();
    expect(l.byId).toHaveBeenCalledWith(scope, "img-7");
    expect(l.chunk).not.toHaveBeenCalled();
    const key = chatImageKey(scope, legacy);
    expect(key).toBe("id:agent:agent-1:img-7");
    expect(urlOf(cache, key)).toBe(`data:image/jpeg;base64,${b64([9, 9])}`);
    expect(chatImageKey({ agentId: "agent-2" }, legacy)).not.toBe(key);
  });

  it("treats a malformed sha as absent", () => {
    expect(chatImageKey(scope, ref("../../etc/passwd"))).toBe(
      "id:agent:agent-1:img-1",
    );
  });

  it("reassembles a big image from its chunks", async () => {
    const blob = Array.from({ length: 10 }, (_, i) => i);
    const l = loader({ [SHA_A]: blob }, 3);
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    cache.load(scope, ref(SHA_A, 10));
    await flush();
    expect(l.chunk.mock.calls.map((c) => c[2])).toEqual([0, 3, 6, 9]);
    expect(urlOf(cache, `sha:${SHA_A}`)).toBe(
      `data:image/png;base64,${b64(blob)}`,
    );
  });

  it("fails a chunk that stops short instead of looping", async () => {
    const onFailure = vi.fn();
    const cache = new ChatImageCache({
      loader: {
        chunk: async () => ({
          data: "",
          media_type: "image/png",
          bytes: 5,
          offset: 0,
        }),
        byId: async () => ({ data: "", media_type: "image/png" }),
      },
      urls: dataUrls,
      onFailure,
    });
    cache.load(scope, ref(SHA_A, 5));
    await flush();
    expect(cache.state(`sha:${SHA_A}`)).toEqual({
      status: "failed",
      reason: "decode",
    });
    expect(onFailure).toHaveBeenCalledWith({
      reason: "decode",
      retry: false,
      bytes: 5,
      source: "chat",
    });
  });

  it("shows a failure until Retry, then loads", async () => {
    const onFailure = vi.fn();
    let fail = true;
    const l = loader({ [SHA_A]: [1, 2] });
    const serve = l.chunk.getMockImplementation() as ChatImageLoader["chunk"];
    l.chunk.mockImplementation(
      async (s: ChatImageScope, sha: string, offset: number) => {
        if (fail) {
          throw Object.assign(new Error("timed out"), { code: "timeout" });
        }

        return serve(s, sha, offset);
      },
    );
    const cache = new ChatImageCache({ loader: l, urls: dataUrls, onFailure });
    const listener = vi.fn();
    cache.subscribe(`sha:${SHA_A}`, listener);
    cache.load(scope, ref(SHA_A, 2));
    await flush();
    expect(cache.state(`sha:${SHA_A}`)).toEqual({
      status: "failed",
      reason: "timeout",
    });
    expect(onFailure).toHaveBeenCalledWith({
      reason: "timeout",
      retry: false,
      bytes: 2,
      source: "chat",
    });

    cache.load(scope, ref(SHA_A, 2)); // scrolling past again doesn't refetch
    expect(l.chunk).toHaveBeenCalledTimes(1);

    fail = false;
    cache.retry(scope, ref(SHA_A, 2));
    expect(cache.state(`sha:${SHA_A}`)).toEqual({ status: "loading" });
    await flush();
    expect(urlOf(cache, `sha:${SHA_A}`)).toBeDefined();
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("leaves a refusal from the computer out of telemetry", async () => {
    const onFailure = vi.fn();
    const cache = new ChatImageCache({
      loader: loader({}),
      urls: dataUrls,
      onFailure,
    });
    cache.load(scope, ref(SHA_A));
    await flush();
    expect(cache.state(`sha:${SHA_A}`)).toEqual({
      status: "failed",
      reason: "host",
    });
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("reads the persistent store before the computer and fills it after", async () => {
    const stored = new Map<string, Uint8Array>([[SHA_B, new Uint8Array([7])]]);
    const persistent: PersistentImageStore = {
      get: async (sha) => {
        const bytes = stored.get(sha);

        return bytes ? { bytes, mediaType: "image/png" } : null;
      },
      put: async (sha, bytes) => {
        stored.set(sha, bytes);
      },
    };
    const l = loader({ [SHA_A]: [1, 2] });
    const cache = new ChatImageCache({ loader: l, urls: dataUrls, persistent });
    cache.load(scope, ref(SHA_A));
    cache.load(scope, ref(SHA_B));
    await flush();
    expect(l.chunk).toHaveBeenCalledTimes(1);
    expect(stored.get(SHA_A)).toEqual(new Uint8Array([1, 2]));
    expect(urlOf(cache, `sha:${SHA_B}`)).toBe(
      `data:image/png;base64,${b64([7])}`,
    );
  });

  it("shows a seeded image without fetching it", () => {
    const l = loader({});
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    const local = ref(undefined, 0, "optimistic-1:img:0");
    cache.seed(scope, local, b64([5]));
    cache.load(scope, local);
    expect(l.byId).not.toHaveBeenCalled();
    expect(urlOf(cache, chatImageKey(scope, local))).toBe(
      `data:image/png;base64,${b64([5])}`,
    );
  });

  it("buckets sizes", () => {
    expect(imageSizeBucket(undefined)).toBe("unknown");
    expect(imageSizeBucket(1000)).toBe("under_1mb");
    expect(imageSizeBucket(2 * 1024 * 1024)).toBe("1_5mb");
    expect(imageSizeBucket(6 * 1024 * 1024)).toBe("over_5mb");
  });
});

/** Serves image files by path in pieces, versioned like the host does. */
function localLoader(files: Record<string, number[]>, chunkSize = 1024) {
  const version = (p: string) => `v${files[p]?.length}-${files[p]?.[0]}`;
  const local = vi.fn(
    async (_s: ChatImageScope, path: string, offset: number, v?: string) => {
      const file = files[path];
      if (!file) {
        throw Object.assign(new Error("Image not available: missing"), {
          code: "not_found",
        });
      }
      if (offset === 0 && v === version(path)) {
        return {
          data: "",
          media_type: "image/png",
          bytes: file.length,
          offset: 0,
          version: v,
          unchanged: true,
        };
      }

      return {
        data: b64(file.slice(offset, offset + chunkSize)),
        media_type: "image/png",
        bytes: file.length,
        offset,
        version: version(path),
      };
    },
  );

  return { ...loader({}), local };
}

describe("local images an agent shows by path", () => {
  it("loads a file in pieces", async () => {
    const l = localLoader({ "/w/a.png": [1, 2, 3, 4, 5] }, 2);
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    cache.loadLocal(scope, "/w/a.png");
    await flush();
    expect(l.local).toHaveBeenCalledTimes(3);
    expect(urlOf(cache, localImageKey(scope, "/w/a.png"))).toBe(
      `data:image/png;base64,${b64([1, 2, 3, 4, 5])}`,
    );
  });

  it("shows a refusal as the host's, not reported as a fetch failure", async () => {
    const onFailure = vi.fn();
    const cache = new ChatImageCache({
      loader: localLoader({}),
      urls: dataUrls,
      onFailure,
    });
    cache.loadLocal(scope, "/w/gone.png");
    await flush();
    expect(cache.state(localImageKey(scope, "/w/gone.png"))).toEqual({
      status: "failed",
      reason: "host",
    });
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("keeps an unchanged file without fetching it again, and shows a changed one as it is now", async () => {
    const files = { "/w/a.png": [1, 2] };
    const l = localLoader(files);
    const cache = new ChatImageCache({ loader: l, urls: dataUrls });
    const key = localImageKey(scope, "/w/a.png");
    cache.loadLocal(scope, "/w/a.png");
    await flush();
    cache.loadLocal(scope, "/w/a.png");
    await flush();
    expect(l.local).toHaveBeenLastCalledWith(scope, "/w/a.png", 0, "v2-1");
    expect(urlOf(cache, key)).toBe(`data:image/png;base64,${b64([1, 2])}`);
    files["/w/a.png"] = [7, 8, 9];
    cache.loadLocal(scope, "/w/a.png");
    await flush();
    expect(urlOf(cache, key)).toBe(`data:image/png;base64,${b64([7, 8, 9])}`);
  });

  it("reports a dropped connection with its source", async () => {
    const onFailure = vi.fn();
    const l = localLoader({});
    l.local.mockRejectedValueOnce(
      Object.assign(new Error("closed"), { code: "closed" }),
    );
    const cache = new ChatImageCache({ loader: l, urls: dataUrls, onFailure });
    cache.loadLocal(scope, "/w/a.png");
    await flush();
    expect(onFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "connection",
        source: "agent_message",
      }),
    );
  });
});
