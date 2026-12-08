// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteSession } from "../lib/protocol";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { useProjectsStore } from "./projects";

const session = {
  id: "s1",
  repo_root: "/src/app",
  kind: "worktree",
  branch: "feat",
  status: "ready",
} as RemoteSession;

function fakeHost(handlers: Record<string, (p: Record<string, unknown>) => unknown>) {
  const request = vi.fn(async (method: string, params: Record<string, unknown>) => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`no ${method}`);
    }

    return handler(params);
  });
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return request;
}

beforeEach(() => resetHostStores());

describe("pausing and resuming sessions", () => {
  it("pauses and reloads the project's sessions", async () => {
    const paused = { ...session, availability: "unavailable", paused_at: 5 };
    const request = fakeHost({
      "sessions.pause": () => ({ accepted: true, refusals: [] }),
      "sessions.list": () => ({ sessions: [paused] }),
    });

    const result = await useProjectsStore.getState().pauseSession(session);

    expect(result.accepted).toBe(true);
    expect(request).toHaveBeenCalledWith(
      "sessions.pause",
      { session_id: "s1" },
      expect.objectContaining({ timeoutMs: expect.any(Number) }),
    );
    expect(useProjectsStore.getState().sessionsByRepo["/src/app"]).toEqual([paused]);
  });

  it("hands back every refusal and leaves the list alone", async () => {
    const refusals = [
      { reason: "uncommitted", message: "2 files have uncommitted changes" },
      { reason: "unpushed", message: "1 commit isn't pushed yet" },
    ];
    const request = fakeHost({
      "sessions.pause": () => ({ accepted: false, refusals }),
    });

    const result = await useProjectsStore.getState().pauseSession(session);

    expect(result).toEqual({ accepted: false, refusals });
    expect(request).not.toHaveBeenCalledWith("sessions.list", expect.anything());
  });

  it("resumes and reloads the project's sessions", async () => {
    const request = fakeHost({
      "sessions.resume": () => ({ accepted: true }),
      "sessions.list": () => ({ sessions: [session] }),
    });

    await useProjectsStore.getState().resumeSession(session);

    expect(request).toHaveBeenCalledWith(
      "sessions.resume",
      { session_id: "s1" },
      expect.objectContaining({ timeoutMs: expect.any(Number) }),
    );
    expect(useProjectsStore.getState().sessionsByRepo["/src/app"]).toEqual([session]);
  });

  it("rejects with the host's reason and still reloads", async () => {
    const reason = "Its branch feat is no longer on origin";
    const request = fakeHost({
      "sessions.resume": () => {
        throw new Error(reason);
      },
      "sessions.list": () => ({ sessions: [session] }),
    });

    await expect(useProjectsStore.getState().resumeSession(session)).rejects.toThrow(
      reason,
    );
    expect(request).toHaveBeenCalledWith("sessions.list", { repo_root: "/src/app" });
  });
});
