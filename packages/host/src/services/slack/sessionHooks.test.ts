import { afterEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { sessionDeletion } from "./sessionHooks";

vi.mock("../session/sessionOps", () => ({
  getSessionStatus: vi.fn(async () => " M a.ts\n?? b.ts\n"),
  getSessionCommitsAhead: vi.fn(async () => 3),
}));

function session(id: string, kind: string, path: string) {
  appState.sessions.set(id, {
    id,
    kind,
    path,
    repo_root: "/work/web",
  } as never);
}

describe("sessionDeletion", () => {
  afterEach(() => appState.sessions.clear());

  it("counts what a worktree session would lose", async () => {
    session("s1", "worktree", "/wt/web/feature");
    await expect(sessionDeletion("s1")).resolves.toEqual({
      sessionId: "s1",
      uncommitted: 2,
      unmerged: 3,
    });
  });

  it("never offers the root checkout, a scratch pad or a gone session", async () => {
    session("root", "project_root", "/work/web");
    session("pad", "scratch_pad", "/pads/1");
    session("odd", "worktree", "/work/web");
    await expect(sessionDeletion("root")).resolves.toBeNull();
    await expect(sessionDeletion("pad")).resolves.toBeNull();
    await expect(sessionDeletion("odd")).resolves.toBeNull();
    await expect(sessionDeletion("missing")).resolves.toBeNull();
  });
});
