import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addHostEventSink } from "@argus/host/bus";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { registerAssistantTools, routePattern } =
  await import("./assistantTools");
const { clearChanges, undoChange } = await import("../assistant/undo");
const { loadAppSettings, saveAppSettings } =
  await import("../appSettings/store");
const { loadUserProjectSettings } =
  await import("../userProjectSettings/store");
const { getProjectConfig } = await import("../session/argusConfig");
const { nodeHostPlatform, resetHostPlatform, setHostPlatform } =
  await import("../../platform");

const ASSISTANT = "assistant-chat";
const OTHER = "agent-other";
let home: string;
let project: string;

async function connect(caller: string) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAssistantTools(server, caller);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);

  return client;
}

async function call(name: string, args: Record<string, unknown>) {
  const client = await connect(ASSISTANT);
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { text: string }[];
    isError?: boolean;
  };

  return { text: result.content[0]!.text, isError: Boolean(result.isError) };
}

function addSession(id: string, kind: "assistant" | "worktree") {
  appState.sessions.set(id, {
    id,
    kind,
    path: home,
    repo_root: home,
  } as never);
}

describe("assistant tools", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-"));
    project = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-project-"));
    process.env.ARGUS_HOME = home;
    appState.repoRoots.add(project);
    addSession("assistant", "assistant");
    addSession("other", "worktree");
    appState.agents.set(ASSISTANT, { sessionId: "assistant" } as never);
    appState.agents.set(OTHER, { sessionId: "other" } as never);
    clearChanges();
  });

  afterEach(() => {
    appState.repoRoots.delete(project);
    appState.sessions.delete("assistant");
    appState.sessions.delete("other");
    appState.agents.delete(ASSISTANT);
    appState.agents.delete(OTHER);
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(project, { recursive: true, force: true });
  });

  it("are only offered to the assistant's agent", async () => {
    // A server with no tools at all doesn't answer tools/list.
    const names = async (caller: string) =>
      (
        await (await connect(caller)).listTools().catch(() => ({ tools: [] }))
      ).tools.map((t) => t.name);
    await expect(names(ASSISTANT)).resolves.toEqual(
      expect.arrayContaining(["get_settings", "update_settings", "navigate"]),
    );
    await expect(names(OTHER)).resolves.not.toContain("update_settings");
  });

  it("changes an app setting and undoes it", async () => {
    saveAppSettings({ theme: "dark" });
    const result = await call("update_settings", {
      scope: "app",
      patch: { theme: "light" },
    });
    expect(result.isError).toBe(false);
    const change = JSON.parse(result.text) as { change_id: string };
    expect(loadAppSettings().theme).toBe("light");

    await undoChange(change.change_id);
    expect(loadAppSettings().theme).toBe("dark");
  });

  it("unsets a setting that was unset before on undo", async () => {
    const result = await call("update_settings", {
      scope: "app",
      patch: { notify_finished: false },
    });
    await undoChange(
      (JSON.parse(result.text) as { change_id: string }).change_id,
    );
    expect(loadAppSettings().notify_finished).toBeUndefined();
  });

  it("changes a per-project preference and undoes it", async () => {
    const result = await call("update_settings", {
      scope: "user_project",
      repo_root: project,
      patch: { branch_prefix: "dbos/" },
    });
    expect(loadUserProjectSettings(project).branch_prefix).toBe("dbos/");
    await undoChange(
      (JSON.parse(result.text) as { change_id: string }).change_id,
    );
    expect(loadUserProjectSettings(project).branch_prefix).toBeUndefined();
  });

  it("changes a project's config and puts the key back on undo", async () => {
    const result = await call("update_settings", {
      scope: "project",
      repo_root: project,
      patch: { browser_url: "http://localhost:5173" },
    });
    expect(result.isError).toBe(false);
    expect(getProjectConfig(project).config.browser_url).toBe(
      "http://localhost:5173",
    );
    await undoChange(
      (JSON.parse(result.text) as { change_id: string }).change_id,
    );
    expect(getProjectConfig(project).config).not.toHaveProperty("browser_url");
  });

  it("refuses unknown keys, bad values, secrets and unknown projects", async () => {
    expect(
      (await call("update_settings", { scope: "app", patch: { nope: 1 } }))
        .isError,
    ).toBe(true);
    expect(
      (
        await call("update_settings", {
          scope: "app",
          patch: { theme: "purple" },
        })
      ).isError,
    ).toBe(true);
    expect(
      (
        await call("update_settings", {
          scope: "app",
          patch: { remote_tunnel_token: "x" },
        })
      ).isError,
    ).toBe(true);
    expect(
      (
        await call("update_settings", {
          scope: "user_project",
          repo_root: "/nowhere",
          patch: { branch_prefix: "x/" },
        })
      ).isError,
    ).toBe(true);
  });

  it("changes a Mac app preference through the app, and undoes it", async () => {
    const prefs: Record<string, unknown> = { editor_font_size: 13 };
    setHostPlatform(
      nodeHostPlatform({
        macPreferences: {
          list: () => [
            {
              key: "editor_font_size",
              type: "number 8–32",
              description: "Code font size.",
              value: prefs.editor_font_size,
            },
          ],
          set: (patch) => Object.assign(prefs, patch),
        },
      }),
    );
    try {
      expect(
        (
          await call("update_settings", {
            scope: "mac",
            patch: { editor_font_size: 99 },
          })
        ).isError,
      ).toBe(true);
      const result = await call("update_settings", {
        scope: "mac",
        patch: { editor_font_size: 14 },
      });
      expect(prefs.editor_font_size).toBe(14);
      await undoChange(
        (JSON.parse(result.text) as { change_id: string }).change_id,
      );
      expect(prefs.editor_font_size).toBe(13);
    } finally {
      resetHostPlatform();
    }
  });

  it("says Mac preferences need the Mac app when none is attached", async () => {
    const result = await call("get_settings", { scope: "mac" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Argus for Mac");
  });

  it("tells only the device that asked where to go", async () => {
    const events: unknown[] = [];
    const off = addHostEventSink((channel, args) => {
      if (channel === "assistant:navigate") {
        events.push(args[0]);
      }
    });
    await call("navigate", { route: "/settings/keyboard" });
    off();
    expect(events).toEqual([
      expect.objectContaining({
        route: "/settings/keyboard",
        device_id: expect.toBeOneOf([null, expect.any(String)]),
      }),
    ]);
  });

  it("finds doc sections", async () => {
    const result = await call("search_docs", { query: "branch prefix" });
    expect(result.isError).toBe(false);
    expect(result.text).toContain(".md");
  });

  it("reports routes as patterns, never ids", () => {
    expect(routePattern("/sessions/abc123/git/history")).toBe(
      "/sessions/:id/git/history",
    );
    expect(routePattern("/automations/upcoming")).toBe("/automations/upcoming");
  });
});
