/**
 * The Assistant manages teammates, automations, blueprints and widgets: every command
 * that changes one has an Assistant tool. A new command fails here until it gets a tool or
 * is listed as a read or an exemption, with why.
 */

import { COMMAND_DOMAINS } from "@argus/remote-protocol";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { registerAssistantTools } = await import("./assistantTools");

const COMMANDS = [
  ...Object.keys(COMMAND_DOMAINS.teammates!),
  ...Object.keys(COMMAND_DOMAINS.automations!),
  ...Object.keys(COMMAND_DOMAINS.blueprints!),
  ...Object.keys(COMMAND_DOMAINS.widgets!),
];

/** Commands that change something, and the Assistant tool that does it. */
const TOOL_FOR: Record<string, string> = {
  teammate_create: "create_teammate",
  teammate_update: "update_teammate",
  teammate_delete: "delete_teammate",
  teammate_soul_save: "update_teammate",
  teammate_create_from_template: "create_teammate_from_template",
  teammate_promote_automation: "move_automation_to_teammate",
  teammate_add_duty: "add_teammate_job",
  teammate_remove_duty: "remove_teammate_job",
  automation_create: "create_automation",
  automation_update: "update_automation",
  automation_delete: "delete_automation",
  automation_set_enabled: "set_automation_enabled",
  automation_follow_add: "follow",
  automation_follow_extend: "extend_follow",
  automation_follow_remove: "unfollow",
  automation_follow_catch_up: "catch_up",
  automation_run_now: "run_automation",
  automation_memory_save: "save_memory",
  automation_memory_delete: "delete_memory",
  blueprint_create: "create_blueprint",
  blueprint_update: "update_blueprint",
  blueprint_delete: "delete_blueprint",
  blueprint_create_project: "create_project_from_blueprint",
  widget_delete: "delete_widget",
  widget_refresh: "refresh_widget",
};

/** Commands that change nothing. */
const READS = new Set([
  "teammates_list",
  "teammate_get",
  "teammate_soul_revise",
  "teammate_templates_list",
  "teammate_threads_list",
  "automations_list",
  "automations_upcoming",
  "automation_webhook_info",
  "automation_runs_list",
  "automation_run_get",
  "signal_sources_list",
  "automation_gate_log_list",
  "automation_draft",
  "automation_playbook_revise",
  "automation_memories_list",
  "automation_calibration",
  "automation_scratch_runs_list",
  "proposals_list",
  "proposal_get",
  "proposal_cleanup_preview",
  "blueprints_list",
  "blueprint_runs_list",
  "blueprint_draft",
  // Saving its result is update_blueprint; revise_blueprint does both.
  "blueprint_revise",
  "widgets_list",
  "widget_templates",
]);

/** Commands that change something but aren't a teammate's or automation's setting. */
const EXEMPT = new Set([
  // Conversation plumbing: opening, resuming and archiving a chat.
  "teammate_thread_open",
  "teammate_thread_resume",
  "teammate_thread_archive",
  // Speaks in Slack as the teammate; the Assistant never posts for it.
  "teammate_slack_post_edit",
  "teammate_slack_post_delete",
  // A new secret the user has to copy into the sender; can't be undone.
  "automation_webhook_rotate",
  // A run's history, not what's set on the automation.
  "automation_cancel_run",
  "automation_run_mark_read",
  "automation_run_delete",
  "automation_run_feedback",
  // Inbox housekeeping.
  "automation_gate_log_dismiss",
  "automation_gate_log_clear",
  "proposal_accept",
  "proposal_request_revision",
  "proposal_perform_cleanup",
  "proposal_dismiss",
  "proposal_resolve",
  // Ad-hoc runs; saving one as an automation is create_automation.
  "automation_run_scratch",
  "automation_scratch_save",
]);

async function assistantToolNames(): Promise<Set<string>> {
  appState.sessions.set("assistant", { kind: "assistant" } as never);
  appState.agents.set("assistant-chat", { sessionId: "assistant" } as never);
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAssistantTools(server, "assistant-chat");
  appState.sessions.delete("assistant");
  appState.agents.delete("assistant-chat");
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);

  return new Set((await client.listTools()).tools.map((t) => t.name));
}

describe("assistant coverage", () => {
  it("has a tool for every teammate, automation and blueprint command that changes something", async () => {
    const tools = await assistantToolNames();
    const unclassified = COMMANDS.filter(
      (c) => !(c in TOOL_FOR) && !READS.has(c) && !EXEMPT.has(c),
    );
    const missingTools = Object.entries(TOOL_FOR)
      .filter(([, tool]) => !tools.has(tool))
      .map(([command, tool]) => `${command} → ${tool}`);

    expect(unclassified).toEqual([]);
    expect(missingTools).toEqual([]);
  });

  it("lists only commands that exist", () => {
    const commands = new Set(COMMANDS);
    const stale = [...Object.keys(TOOL_FOR), ...READS, ...EXEMPT].filter(
      (c) => !commands.has(c),
    );

    expect(stale).toEqual([]);
  });
});
