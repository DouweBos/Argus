import { describe, expect, it } from "vitest";
import { mcpToolReads } from "./mcpReadOnly";

const NO_HINTS = { readOnly: null, destructive: null };

describe("mcpToolReads", () => {
  it("lets a claude.ai Slack connector read, never post", () => {
    for (const tool of [
      "slack_read_thread",
      "slack_read_channel",
      "slack_search_public",
      "slack_search_public_and_private",
      "slack_search_channels",
      "slack_search_users",
      "slack_read_user_profile",
      "slack_read_file",
      "slack_read_canvas",
    ]) {
      expect(mcpToolReads(`mcp__claude_ai_Slack__${tool}`, undefined)).toBe(
        true,
      );
    }
    for (const tool of [
      "slack_send_message",
      "slack_send_message_draft",
      "slack_schedule_message",
      "slack_create_canvas",
      "slack_update_canvas",
    ]) {
      expect(mcpToolReads(`mcp__claude_ai_Slack__${tool}`, undefined)).toBe(
        false,
      );
    }
  });

  it("keeps a curated connector's writes out even if the server calls them read-only", () => {
    expect(
      mcpToolReads("mcp__claude_ai_Slack__slack_send_message", {
        readOnly: true,
        destructive: null,
      }),
    ).toBe(false);
  });

  it("goes by the server's annotations when it gives them", () => {
    expect(
      mcpToolReads("mcp__claude_ai_Acme__lookup_order", {
        readOnly: true,
        destructive: false,
      }),
    ).toBe(true);
    expect(
      mcpToolReads("mcp__claude_ai_Acme__get_order", {
        readOnly: false,
        destructive: null,
      }),
    ).toBe(false);
    expect(
      mcpToolReads("mcp__claude_ai_Acme__lookup_order", {
        readOnly: true,
        destructive: true,
      }),
    ).toBe(false);
  });

  it("applies the same rule to plugin servers, by verb when unannotated", () => {
    expect(
      mcpToolReads("mcp__plugin_plex-tools_linear__list_issues", NO_HINTS),
    ).toBe(true);
    expect(
      mcpToolReads("mcp__plugin_plex-tools_figma__get_screenshot", undefined),
    ).toBe(true);
    expect(
      mcpToolReads("mcp__plugin_plex-tools_linear__create_comment", NO_HINTS),
    ).toBe(false);
    expect(
      mcpToolReads("mcp__claude_ai_Notion__notion_search", undefined),
    ).toBe(true);
    expect(mcpToolReads("Bash", undefined)).toBe(false);
  });
});
