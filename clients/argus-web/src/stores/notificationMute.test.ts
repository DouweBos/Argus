// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteSession } from "../lib/protocol";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { setProjectMuted, setSessionMuted } from "./notificationMute";
import { useProjectsStore } from "./projects";

const session = {
  id: "s1",
  repo_root: "/src/a",
  notifications_muted: false,
} as RemoteSession;

/** A host whose mute calls hang until `release`, so the optimistic state shows. */
function fakeHost() {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = vi.fn(async (method: string) => {
    switch (method) {
      case "projects.set_muted":
      case "sessions.set_muted":
        await gate;

        return { accepted: true };
      case "projects.list":
        return {
          projects: [{ repo_root: "/src/a", name: "a", notifications_muted: true }],
        };
      case "sessions.list":
        return { sessions: [{ ...session, notifications_muted: true }] };
      default:
        throw new Error(`no ${method}`);
    }
  });
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return { request, release };
}

afterEach(() => resetHostStores());

describe("notification mute", () => {
  it("mutes a project at once, then takes the host's list", async () => {
    useProjectsStore.setState({
      projects: [{ repo_root: "/src/a", name: "a", notifications_muted: false }],
    });
    const { request, release } = fakeHost();
    const done = setProjectMuted("/src/a", true);
    expect(useProjectsStore.getState().projects[0]?.notifications_muted).toBe(true);
    release();
    await done;
    expect(request).toHaveBeenCalledWith("projects.set_muted", {
      repo_root: "/src/a",
      muted: true,
    });
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith("projects.list", {}),
    );
  });

  it("mutes a session at once, then reloads its project's sessions", async () => {
    useProjectsStore.setState({ sessionsByRepo: { "/src/a": [session] } });
    const { request, release } = fakeHost();
    const done = setSessionMuted(session, true);
    expect(
      useProjectsStore.getState().sessionsByRepo["/src/a"]?.[0]
        ?.notifications_muted,
    ).toBe(true);
    release();
    await done;
    expect(request).toHaveBeenCalledWith("sessions.set_muted", {
      session_id: "s1",
      muted: true,
    });
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith("sessions.list", {
        repo_root: "/src/a",
      }),
    );
  });
});
