import type { Session } from "../session/models";
import type { LlmRunner, LlmRunnerHandle } from "@argus/agent-runner/types";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitHostEvent, resetHostEventSinks } from "@argus/host/bus";

vi.mock("./spawnStamp", () => ({ spawnConfigStamp: async () => "stamp" }));
vi.mock("@argus/claude-accounts/accounts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAccountForSession: () => "personal",
  envForAccount: () => ({ ...process.env }),
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./checkpoints", () => ({
  createCheckpoint: async () => ({ id: "cp" }),
}));
vi.mock("../llm/titleGenerator", () => ({
  generateChatTitle: async () => null,
}));

const { appState } = await import("../../state");
const { registerRunner } = await import("../llm/registry");
const { startAgent } = await import("./agentService");
const { startHostConversations, stopHostConversations } =
  await import("./conversation/hostDriver");
const { submitAgentMessage } = await import("./conversation/actions");
const { liveConversation, resetLive } =
  await import("@argus/conversation/live");

const init = vi.hoisted(() => ({ release: () => {} }));

function fakeRunner(): LlmRunner {
  return {
    id: "claude-code",
    displayName: "Claude Code",
    isCustom: false,
    capabilities: () => ({
      supportsMcp: false,
      supportsTranscriptFork: true,
      supportsSetModel: true,
      supportsSetPermissionMode: true,
      supportsSetEffort: true,
      supportsInterrupt: true,
      supportsSideQuestion: true,
    }),
    defaultModel: () => null,
    preflight: async () => ({ ok: true, binPath: "/usr/bin/fake" }),
    spawn: async () =>
      ({
        runnerId: "claude-code",
        on: () => {},
        send: vi.fn(),
        interrupt: vi.fn(),
        setModel: vi.fn(async () => undefined),
        setPermissionMode: vi.fn(async () => undefined),
        setEffort: vi.fn(),
        respondToPermission: vi.fn(),
        kill: vi.fn(async () => undefined),
        initializeResponse: () => ({ commands: [], models: [] }),
        waitForInit: () =>
          new Promise<void>((resolve) => {
            init.release = resolve;
          }),
        cleanup: vi.fn(),
      }) as unknown as LlmRunnerHandle,
    oneShot: async () => null,
  };
}

describe("a message sent while its agent is still starting", () => {
  beforeEach(() => {
    registerRunner(fakeRunner());
    const dir = mkdtempSync(path.join(os.tmpdir(), "argus-send-start-"));
    appState.sessions.set("s1", {
      id: "s1",
      path: dir,
      repo_root: dir,
      kind: "worktree",
      runner_id: "claude-code",
    } as unknown as Session);
    startHostConversations();
  });

  afterEach(() => {
    stopHostConversations();
    resetHostEventSinks();
    resetLive();
    appState.agents.clear();
    appState.sessions.clear();
  });

  it("is recorded before the reply", async () => {
    const starting = startAgent(
      "s1",
      undefined,
      "default",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "a1",
      undefined,
      false,
    );
    await vi.waitFor(() => expect(appState.agents.has("a1")).toBe(true));

    // Registered but not initialized: a client can already reach it.
    await submitAgentMessage("a1", { text: "Which automations run?" });
    init.release();
    const info = await starting;
    emitHostEvent("agent:started", info);
    emitHostEvent(
      "agent:event:a1",
      JSON.stringify({
        type: "assistant",
        message: {
          id: "m1",
          role: "assistant",
          content: [{ type: "text", text: "Eleven." }],
        },
      }),
    );

    const roles = liveConversation("a1")?.messages.map((m) => m.role);
    expect(roles).toEqual(["user", "assistant"]);
    expect(liveConversation("a1")?.messages[0]?.textBlocks).toEqual([
      "Which automations run?",
    ]);
  });
});
