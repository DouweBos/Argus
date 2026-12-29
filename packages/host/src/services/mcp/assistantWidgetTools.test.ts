import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { registerAssistantTools } = await import("./assistantTools");
const { clearChanges, listChanges, undoChange } =
  await import("../assistant/undo");
const { noteAssistantMessage, resetConfirmations } =
  await import("../assistant/confirm");
const { getWidget, resetWidgets } = await import("../widgets/manager");

const ASSISTANT = "assistant-chat";
let home: string;

async function call(name: string, args: Record<string, unknown> = {}) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAssistantTools(server, ASSISTANT);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { text: string }[];
    isError?: boolean;
  };

  return { text: result.content[0]!.text, isError: Boolean(result.isError) };
}

const input = (source: Record<string, unknown>) => ({
  title: "PRs to review",
  accent: "blue",
  sizes: ["small", "medium"],
  layout: {
    type: "metric",
    value: "{{ prs | count }}",
    label: "PRs to review",
  },
  link: null,
  source,
  refresh_minutes: 15,
});

describe("assistant widget tools", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-widget-tools-"));
    process.env.ARGUS_HOME = home;
    resetWidgets();
    clearChanges();
    resetConfirmations();
    appState.sessions.set("assistant", { kind: "assistant" } as never);
    appState.agents.set(ASSISTANT, { sessionId: "assistant" } as never);
  });

  afterEach(() => {
    resetWidgets();
    appState.sessions.delete("assistant");
    appState.agents.delete(ASSISTANT);
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("creates a widget with a preview card and Undo", async () => {
    const result = await call("create_widget", {
      input: input({ kind: "none", data: { prs: [1, 2, 3, 4] } }),
      prompt: "my PRs",
    });
    const card = JSON.parse(result.text) as {
      widget_id: string;
      change_id: string;
    };

    expect(result.isError).toBe(false);
    const [change] = listChanges();
    expect(change).toMatchObject({ kind: "widget", action: "create" });
    expect(change!.widget?.view?.value).toBe("4");

    await undoChange(card.change_id);
    expect(getWidget(card.widget_id)).toBeNull();
  });

  it("runs a command only after the user says yes to it", async () => {
    const created = JSON.parse(
      (
        await call("create_widget", {
          input: input({
            kind: "command",
            command: "echo '{\"prs\":[1,2]}'",
            repo_root: home,
            approved: true,
          }),
          prompt: "my PRs",
        })
      ).text,
    ) as { widget_id: string; status: string; next: string };

    expect(created.status).toBe("needs_approval");
    expect(listChanges()[0]!.widget?.pending_command).toContain("echo");

    const asked = await call("approve_widget_command", {
      widget_id: created.widget_id,
    });
    const token = /confirmation "([0-9a-f]+)"/.exec(asked.text)![1];
    const early = await call("approve_widget_command", {
      widget_id: created.widget_id,
      confirmation: token,
    });
    expect(early.text).toMatch(/hasn't answered/);

    noteAssistantMessage("assistant");
    await call("approve_widget_command", {
      widget_id: created.widget_id,
      confirmation: token,
    });
    expect(getWidget(created.widget_id)).toMatchObject({
      status: "ok",
      view: expect.objectContaining({ value: "2" }),
    });
  });
});
