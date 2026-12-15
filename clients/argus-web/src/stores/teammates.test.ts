// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import type { TeammateSummary } from "@argus/remote-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { unreadTeammates, useTeammatesStore } from "./teammates";

const summary = (id: string, unread: boolean) =>
  ({ teammate: { id }, has_unread_report: unread }) as unknown as TeammateSummary;

afterEach(() => resetHostStores());

describe("teammates unread", () => {
  it("counts only teammates with an unread report", () => {
    expect(
      unreadTeammates([summary("a", true), summary("b", false)]).map(
        (t) => t.teammate.id,
      ),
    ).toEqual(["a"]);
  });

  it("clears a teammate's unread dot once its conversation opens", async () => {
    const request = vi.fn(async (method: string) =>
      method === "teammates.open_thread"
        ? { thread: { id: "t1" }, agent_id: "ag1" }
        : { threads: [] },
    );
    useConnectionStore.setState({
      transport: { request } as unknown as Transport,
      connection: "ready",
    });
    useTeammatesStore.setState({
      summaries: [summary("a", true), summary("b", true)],
    });
    await useTeammatesStore.getState().openThread("a", null);
    expect(
      unreadTeammates(useTeammatesStore.getState().summaries).map(
        (t) => t.teammate.id,
      ),
    ).toEqual(["b"]);
  });
});

describe("teammates order", () => {
  it("keeps the host's order: working first, then last activity", async () => {
    const teammates = [summary("working", false), summary("recent", false), summary("old", true)];
    const request = vi.fn(async () => ({ teammates }));
    useConnectionStore.setState({
      transport: { request } as unknown as Transport,
      connection: "ready",
    });
    await useTeammatesStore.getState().refresh();
    expect(
      useTeammatesStore.getState().summaries.map((t) => t.teammate.id),
    ).toEqual(["working", "recent", "old"]);
  });
});
