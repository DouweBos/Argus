import type { GatewayContext } from "./capabilities";
import type { Session } from "../session/models";
import type { AgentConversation } from "@argus/conversation/types";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const historyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "argus-cap-img-"));

vi.mock("../../state", () => ({
  appState: {
    agents: new Map(),
    agentPendingPermissions: new Map(),
    sessions: new Map(),
  },
}));
vi.mock("../mcp/projectDiscovery", () => ({
  collectAllProjects: vi.fn(() => [{ path: "/repo" }]),
}));
vi.mock("../agent/chatHistory", async () => {
  const actual = await import("@argus/conversation/chatHistory");
  actual.configureChatHistory({ dir: () => historyRoot, enabled: () => true });

  return actual;
});

const { appState } = await import("../../state");
const { dispatch } = await import("./capabilities");
const { resetLive, seedLive } = await import("@argus/conversation/live");
const { startChatImages } = await import("../agent/chatImages");
const { setClientFeatures, dropClientFeatures } =
  await import("./clientFeatures");
const { CHAT_IMAGE_CHUNK } = await import("@argus/conversation/chatImages");

function ctxFor(connectionId: string, scoped = false): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities: ["monitor"],
      created_at: 0,
      last_seen: null,
    },
    connectionId,
    outstandingPermissions: new Set(),
    ...(scoped ? { scope: { agent_ids: ["a1"], device_keys: [] } } : {}),
  };
}

function png(seed: string, bytes = 128): Buffer {
  const out = Buffer.alloc(bytes);
  crypto.createHash("sha256").update(seed).digest().copy(out);

  return out;
}

const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");

const shot = png("shot");
const other = png("other");

function conversation(...shots: Buffer[]): AgentConversation {
  return {
    messages: shots.map((s, i) => ({
      id: `m${i}`,
      role: "assistant" as const,
      textBlocks: [],
      timestamp: i,
      toolCalls: [
        {
          id: `t${i}`,
          name: "screenshot",
          input: {},
          result: [
            {
              type: "image" as const,
              source: {
                type: "base64" as const,
                media_type: "image/png",
                data: s.toString("base64"),
              },
            },
          ],
        },
      ],
    })),
  } as AgentConversation;
}

describe("chat images over the gateway", () => {
  beforeEach(() => {
    resetLive();
    startChatImages();
    appState.sessions.clear();
    appState.agents.clear();
    appState.sessions.set("s1", { id: "s1", repo_root: "/repo" } as Session);
    appState.agents.set("a1", { sessionId: "s1" } as never);
    appState.agents.set("a2", { sessionId: "s1" } as never);
    seedLive("a1", conversation(shot));
    // Another chat in the same project stores `other`.
    seedLive("a2", conversation(other));
    dropClientFeatures("old");
    setClientFeatures("new", ["image_refs"]);
  });

  afterAll(() => {
    fs.rmSync(historyRoot, { force: true, recursive: true });
  });

  it("gives sha256 refs to clients that declared image_refs, and the old shape to others", async () => {
    const page = (await dispatch(
      "agents.transcript",
      { agent_id: "a1" },
      ctxFor("new"),
    )) as { messages: { tool_calls: { result_blocks: unknown[] }[] }[] };
    expect(page.messages[0]?.tool_calls[0]?.result_blocks[0]).toEqual({
      type: "image",
      image_id: "m0:t0:0",
      media_type: "image/png",
      sha256: sha(shot),
      bytes: shot.length,
    });

    const old = (await dispatch(
      "agents.transcript",
      { agent_id: "a1" },
      ctxFor("old"),
    )) as typeof page;
    expect(old.messages[0]?.tool_calls[0]?.result_blocks[0]).toEqual({
      type: "image",
      image_id: "m0:t0:0",
      media_type: "image/png",
    });
  });

  it("still resolves an old client's positional id from the blob store", async () => {
    await expect(
      dispatch(
        "agents.image",
        { agent_id: "a1", image_id: "m0:t0:0" },
        ctxFor("old"),
      ),
    ).resolves.toEqual({
      data: shot.toString("base64"),
      media_type: "image/png",
    });
  });

  it("serves an image by sha256 from the agent's project or a repo root", async () => {
    const byAgent = await dispatch(
      "agents.chat_image",
      { agent_id: "a1", sha256: sha(shot) },
      ctxFor("new"),
    );
    expect(byAgent).toEqual({
      data: shot.toString("base64"),
      media_type: "image/png",
      bytes: shot.length,
      offset: 0,
    });
    const byRepo = await dispatch(
      "agents.chat_image",
      { repo_root: "/repo", sha256: sha(other) },
      ctxFor("new"),
    );
    expect(byRepo).toMatchObject({ bytes: other.length, offset: 0 });
  });

  it(
    "sends a screenshot bigger than a frame in pieces",
    { timeout: 60_000 },
    async () => {
      const big = png("big", CHAT_IMAGE_CHUNK * 2 + 10);
      seedLive("a1", conversation(big));
      const first = (await dispatch(
        "agents.chat_image",
        { agent_id: "a1", sha256: sha(big) },
        ctxFor("new"),
      )) as { data: string; bytes: number };
      expect(first.bytes).toBe(big.length);
      // Base64 of one piece stays well under the gateway's 16 MiB frame.
      expect(first.data.length).toBeLessThan(8 * 1024 * 1024);
    },
  );

  it("rejects a malformed sha256 and one the store doesn't hold", async () => {
    for (const bad of ["../../etc/passwd", "XYZ", "A".repeat(64)]) {
      await expect(
        dispatch(
          "agents.chat_image",
          { agent_id: "a1", sha256: bad },
          ctxFor("new"),
        ),
      ).rejects.toThrow("Invalid image sha256");
    }
    await expect(
      dispatch(
        "agents.chat_image",
        { agent_id: "a1", sha256: "0".repeat(64) },
        ctxFor("new"),
      ),
    ).rejects.toThrow("Image not found");
    await expect(
      dispatch(
        "agents.chat_image",
        { repo_root: "/elsewhere", sha256: sha(shot) },
        ctxFor("new"),
      ),
    ).rejects.toThrow("unknown repo_root");
  });

  it("gives raw transcripts inline images only to clients from before image_refs", async () => {
    const { runInConnection } = await import("@argus/gateway/connectionScope");
    const { wantsInlineImages } = await import("./clientFeatures");
    expect(runInConnection("old", wantsInlineImages)).toBe(true);
    expect(runInConnection("new", wantsInlineImages)).toBe(false);
    // In-process callers (the host itself) never need the bytes inline.
    expect(wantsInlineImages()).toBe(false);
  });

  it("lets a huddle guest read only images its agent's chat shows", async () => {
    const guest = ctxFor("new", true);
    await expect(
      dispatch(
        "agents.chat_image",
        { agent_id: "a1", sha256: sha(shot) },
        guest,
      ),
    ).resolves.toMatchObject({ bytes: shot.length });
    await expect(
      dispatch(
        "agents.chat_image",
        { agent_id: "a1", sha256: sha(other) },
        guest,
      ),
    ).rejects.toThrow("Image not found");
    await expect(
      dispatch(
        "agents.chat_image",
        { repo_root: "/repo", sha256: sha(other) },
        guest,
      ),
    ).rejects.toThrow();
  });
});
