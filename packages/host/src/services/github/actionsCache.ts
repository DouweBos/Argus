/**
 * Shared reads for GitHub Actions polling. Every client polling the same
 * endpoint within the fresh window gets one answer; past it, a conditional
 * request (`If-None-Match`) comes back 304 when nothing changed, which GitHub
 * doesn't count against the rate limit.
 */

/** Polls arrive every ~5s; answers this young are shared without asking GitHub. */
export const FRESH_MS = 4_000;
/** Below this many requests left in the hour, answers stay fresh for longer. */
export const LOW_REMAINING = 1_000;
export const LOW_FRESH_MS = 30_000;
const MAX_ENTRIES = 500;

export interface ConditionalAnswer {
  /** 304 when the cached body still holds. */
  status: 200 | 304;
  etag: string | null;
  body: unknown;
  /** `X-RateLimit-Remaining`, when GitHub sent it. */
  remaining: number | null;
}

interface Entry {
  at: number;
  body: unknown;
  etag: string | null;
}

const entries = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let remaining: number | null = null;

function freshMs(ttl: number): number {
  return remaining !== null && remaining < LOW_REMAINING
    ? Math.max(ttl, LOW_FRESH_MS)
    : ttl;
}

/**
 * The body at `key`, asking GitHub only when the cached one is older than
 * `ttl` and never twice at once.
 */
export function cachedGet(
  key: string,
  fetch: (etag: string | null) => Promise<ConditionalAnswer>,
  ttl: number = FRESH_MS,
  now: () => number = Date.now,
): Promise<unknown> {
  const hit = entries.get(key);
  if (hit && now() - hit.at < freshMs(ttl)) {
    return Promise.resolve(hit.body);
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending;
  }
  const request = fetch(hit?.etag ?? null)
    .then((answer) => {
      if (answer.remaining !== null) {
        remaining = answer.remaining;
      }
      const body = answer.status === 304 && hit ? hit.body : answer.body;
      entries.delete(key);
      entries.set(key, {
        at: now(),
        body,
        etag: answer.etag ?? hit?.etag ?? null,
      });
      if (entries.size > MAX_ENTRIES) {
        entries.delete(entries.keys().next().value!);
      }

      return body;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);

  return request;
}

/** After a rerun, cancel or dispatch, the repo's next reads go to GitHub. */
export function invalidateRepo(prefix: string): void {
  for (const key of entries.keys()) {
    if (key.startsWith(prefix)) {
      entries.delete(key);
    }
  }
}

/** Test-only. */
export function resetActionsCache(): void {
  entries.clear();
  inflight.clear();
  remaining = null;
}
