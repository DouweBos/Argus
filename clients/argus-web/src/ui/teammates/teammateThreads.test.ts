import type { TeammateThread } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { mainThread, sideThreads } from "./teammateThreads";

const thread = (id: string, patch: Partial<TeammateThread> = {}): TeammateThread => ({
  id,
  teammate_id: "tm",
  surface: "direct",
  title: id,
  agent_id: `agent-${id}`,
  created_at: 0,
  last_opened_at: 0,
  archived: false,
  ...patch,
});

describe("mainThread", () => {
  it("is the one the host marks main", () => {
    const threads = [
      thread("newer", { created_at: 9 }),
      thread("main", { created_at: 1, main: true }),
    ];
    expect(mainThread(threads)?.id).toBe("main");
  });

  it("falls back to the newest live direct thread on older hosts", () => {
    const threads = [
      thread("old", { created_at: 1 }),
      thread("slack", { created_at: 9, surface: "slack" }),
      thread("gone", { created_at: 8, archived: true }),
      thread("new", { created_at: 5 }),
    ];
    expect(mainThread(threads)?.id).toBe("new");
  });

  it("is null without a direct thread", () => {
    expect(mainThread([])).toBeNull();
    expect(mainThread([thread("s", { surface: "linear" })])).toBeNull();
  });
});

describe("sideThreads", () => {
  it("is every other live thread, newest message first", () => {
    const threads = [
      thread("main", { main: true, last_message_at: 99 }),
      thread("earlier", { last_opened_at: 3 }),
      thread("slack", { surface: "slack", last_message_at: 7 }),
      thread("archived", { surface: "linear", archived: true, last_message_at: 50 }),
      thread("linear", { surface: "linear", last_opened_at: 1, last_message_at: 5 }),
    ];
    expect(sideThreads(threads).map((t) => t.id)).toEqual(["slack", "linear", "earlier"]);
  });

  it("leaves out the stand-in main chat too", () => {
    const threads = [thread("a", { created_at: 1 }), thread("b", { created_at: 2 })];
    expect(sideThreads(threads).map((t) => t.id)).toEqual(["a"]);
  });
});
