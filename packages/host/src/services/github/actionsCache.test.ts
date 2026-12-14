import { beforeEach, describe, expect, it } from "vitest";
import {
  cachedGet,
  FRESH_MS,
  invalidateRepo,
  LOW_FRESH_MS,
  resetActionsCache,
  type ConditionalAnswer,
} from "./actionsCache";

describe("actions cache", () => {
  const state = { clock: 0, calls: [] as (string | null)[] };
  const now = () => state.clock;
  const answer =
    (a: Partial<ConditionalAnswer>) =>
    async (etag: string | null): Promise<ConditionalAnswer> => {
      state.calls.push(etag);

      return { status: 200, etag: "e1", body: "fresh", remaining: 4000, ...a };
    };

  beforeEach(() => {
    resetActionsCache();
    state.clock = 0;
    state.calls = [];
  });

  it("coalesces concurrent reads into one request", async () => {
    const [a, b] = await Promise.all([
      cachedGet("k", answer({}), FRESH_MS, now),
      cachedGet("k", answer({}), FRESH_MS, now),
    ]);
    expect([a, b]).toEqual(["fresh", "fresh"]);
    expect(state.calls).toHaveLength(1);
  });

  it("shares a young answer and revalidates an old one with its etag", async () => {
    await cachedGet("k", answer({}), FRESH_MS, now);
    state.clock = FRESH_MS - 1;
    await cachedGet("k", answer({}), FRESH_MS, now);
    expect(state.calls).toEqual([null]);
    state.clock = FRESH_MS + 1;
    const body = await cachedGet(
      "k",
      answer({ status: 304, body: null }),
      FRESH_MS,
      now,
    );
    expect(body).toBe("fresh");
    expect(state.calls).toEqual([null, "e1"]);
  });

  it("slows down when the rate limit runs low", async () => {
    await cachedGet("k", answer({ remaining: 10 }), FRESH_MS, now);
    state.clock = LOW_FRESH_MS - 1;
    await cachedGet("k", answer({}), FRESH_MS, now);
    expect(state.calls).toHaveLength(1);
  });

  it("forgets a repo's answers after it changes", async () => {
    await cachedGet("gh/o/r/runs", answer({}), FRESH_MS, now);
    invalidateRepo("gh/o/r/");
    await cachedGet("gh/o/r/runs", answer({}), FRESH_MS, now);
    expect(state.calls).toEqual([null, null]);
  });
});
