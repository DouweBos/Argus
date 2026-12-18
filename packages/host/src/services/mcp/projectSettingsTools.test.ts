import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

const stored = new Map<string, Record<string, unknown>>();
const caller = {
  automation: null as unknown,
  teammate: null as unknown,
};

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./automationCaller", () => ({
  automationRunForAgent: () => caller.automation,
  teammateThreadForAgent: () => caller.teammate,
}));
vi.mock("../session/argusConfig", () => ({
  getProjectConfig: (root: string) => ({ config: stored.get(root) ?? {} }),
  saveProjectConfig: (root: string, config: Record<string, unknown>) =>
    stored.set(root, config),
  storeProjectLayer: (root: string, layer: Record<string, unknown>) =>
    stored.set(root, layer),
}));
vi.mock("../userProjectSettings/store", () => ({
  loadHostArgusConfig: (root: string) => stored.get(root) ?? null,
  loadUserProjectSettings: () => ({}),
  saveUserProjectSettings: () => {},
}));

const { capture } = await import("../telemetry/telemetry");
const { registerProjectSettingsTools } = await import("./projectSettingsTools");
const { clearChanges, recordChange, undoChange, listChanges } =
  await import("../assistant/undo");

const ROOT = "/repos/mirage";

function seat(agentId: string, kind: string) {
  appState.sessions.set(`s-${agentId}`, {
    id: `s-${agentId}`,
    kind,
    repo_root: ROOT,
  } as never);
  appState.agents.set(agentId, { sessionId: `s-${agentId}` } as never);
}

async function connect(agentId: string | null) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerProjectSettingsTools(server, agentId);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);

  return client;
}

async function toolNames(agentId: string | null) {
  const client = await connect(agentId);
  try {
    return (await client.listTools()).tools.map((t) => t.name);
  } catch {
    return [];
  }
}

function resultText(result: unknown): string {
  return (result as { content: { text: string }[] }).content[0].text;
}

describe("agent project settings", () => {
  beforeEach(() => {
    stored.clear();
    appState.repoRoots.add(ROOT);
    caller.automation = null;
    caller.teammate = null;
    clearChanges();
    vi.mocked(capture).mockClear();
  });

  afterEach(() => {
    appState.repoRoots.delete(ROOT);
    appState.sessions.clear();
    appState.agents.clear();
  });

  describe("project settings tools", () => {
    it("changes its own project's settings and returns a change card", async () => {
      seat("a1", "worktree");
      stored.set(ROOT, { setup: ["pnpm install"] });
      const client = await connect("a1");

      const read = JSON.parse(
        resultText(
          await client.callTool({
            name: "get_project_settings",
            arguments: {},
          }),
        ),
      ) as { values: Record<string, unknown>; keys: { key: string }[] };
      expect(read.values).toEqual({ setup: ["pnpm install"] });
      expect(read.keys.map((k) => k.key)).toContain("teardown");

      const changed = JSON.parse(
        resultText(
          await client.callTool({
            name: "update_project_settings",
            arguments: { patch: { setup: ["pnpm install", "pnpm build"] } },
          }),
        ),
      ) as { change_id: string; scope: string; repo_root: string };
      expect(changed).toMatchObject({ scope: "project", repo_root: ROOT });
      expect(stored.get(ROOT)?.setup).toEqual(["pnpm install", "pnpm build"]);
      expect(capture).toHaveBeenCalledWith("agent_project_settings_changed", {
        key_count: 1,
      });

      await undoChange(changed.change_id);
      expect(stored.get(ROOT)?.setup).toEqual(["pnpm install"]);
    });

    it("refuses keys outside the catalog", async () => {
      seat("a1", "project_root");
      const client = await connect("a1");
      const result = await client.callTool({
        name: "update_project_settings",
        arguments: { patch: { agent_prompt: "Be nice" } },
      });
      expect(result.isError).toBe(true);
      expect(resultText(result)).toContain("Unknown project setting");
      expect(stored.has(ROOT)).toBe(false);
    });

    it("is not offered outside a project's own sessions", async () => {
      seat("a1", "assistant");
      seat("a2", "scratch_pad");
      seat("a3", "automation_host");
      await expect(toolNames(null)).resolves.not.toContain(
        "update_project_settings",
      );
      for (const id of ["a1", "a2", "a3"]) {
        await expect(toolNames(id)).resolves.not.toContain(
          "update_project_settings",
        );
      }

      seat("a4", "worktree");
      caller.teammate = { teammateId: "t", threadId: "th" };
      await expect(toolNames("a4")).resolves.not.toContain(
        "update_project_settings",
      );
      caller.teammate = null;
      await expect(toolNames("a4")).resolves.toContain(
        "update_project_settings",
      );
    });
  });

  describe("undo store", () => {
    it("keeps agents' changes when the assistant starts over", () => {
      const assistants = recordChange(
        {
          kind: "setting",
          action: "update",
          scope: "app",
          repo_root: null,
          subject: null,
          deltas: [],
        },
        () => {},
      );
      const agents = recordChange(
        {
          kind: "setting",
          action: "update",
          scope: "project",
          repo_root: ROOT,
          subject: null,
          deltas: [],
        },
        () => {},
        undefined,
        "agent",
      );
      clearChanges();
      const ids = listChanges().map((c) => c.id);
      expect(ids).toContain(agents.id);
      expect(ids).not.toContain(assistants.id);
    });
  });
});
