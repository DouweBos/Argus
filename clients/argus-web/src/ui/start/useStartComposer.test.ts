// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { Transport } from "@argus/remote-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteSession } from "../../lib/protocol";
import { useConnectionStore } from "../../stores/connection";
import { useStartComposer } from "./useStartComposer";

afterEach(() => {
  useConnectionStore.setState({ identity: null, transport: null });
});

describe("the start composer", () => {
  it("keeps its draft on the device: there is no agent to share it under", async () => {
    const methods: string[] = [];
    useConnectionStore.setState({
      transport: {
        request: vi.fn(async (method: string) => {
          methods.push(method);
          throw new Error(`unknown method ${method}`);
        }),
        disconnect: vi.fn(),
      } as unknown as Transport,
      connection: "ready",
      identity: { deviceId: "d" } as never,
      capabilities: ["monitor", "control"],
    });
    const session = {
      id: "s1",
      kind: "worktree",
      repo_root: "/r",
    } as unknown as RemoteSession;
    const { result } = renderHook(() =>
      useStartComposer(session, null, () => {}),
    );
    act(() => {
      result.current.setPrompt("a new agent's task");
      result.current.setImages([
        {
          id: "i1",
          name: "i.png",
          previewUrl: "data:image/png;base64,AA",
          attachment: { data: "AA", media_type: "image/png" },
        },
      ]);
    });
    await new Promise((r) => setTimeout(r, 400));
    expect(methods.filter((m) => m.startsWith("agents.draft_"))).toEqual([]);
    expect(
      Object.keys(localStorage).filter((k) => k.includes("composerDraft")),
    ).toEqual([]);
  });
});
