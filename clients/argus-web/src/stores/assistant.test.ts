import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.fn();
vi.mock("../lib/request", () => ({ request }));
vi.mock("./connection", () => ({ readyTransport: () => ({}) }));
vi.mock("./transcripts", () => ({
  useTranscriptsStore: { getState: () => ({}) },
}));

const { useAssistantStore } = await import("./assistant");

const change = {
  id: "c1",
  kind: "setting",
  action: "update",
  scope: "project",
  repo_root: "/r",
  subject: null,
  deltas: [],
  undoable: true,
  undone: false,
  at: 1,
};

describe("assistant changes", () => {
  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({ changes: [change] });
  });

  it("loads an unknown change once", async () => {
    const { ensureChange } = useAssistantStore.getState();
    ensureChange("c1");
    await vi.waitFor(() =>
      expect(useAssistantStore.getState().changes.c1).toBeDefined(),
    );
    ensureChange("c1");
    ensureChange("gone");
    ensureChange("gone");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });
});
