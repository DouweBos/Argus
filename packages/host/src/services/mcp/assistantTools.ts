/**
 * The Argus assistant's own tools: settings, navigation, the docs, and
 * automations, teammates and blueprints (`./assistantWorkTools`).
 * Registered only for the assistant's agent, never advertised to others.
 */

import { AssistantSettingScope } from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import { searchDocs } from "../assistant/docs";
import {
  assistantClient,
  assistantDeviceId,
  isAssistantSession,
} from "../assistant/session";
import { readSettings, updateSettings } from "../assistant/settings";
import { changeResult } from "../assistant/undo";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { registerAssistantWorkTools } from "./assistantWorkTools";

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

function failure(e: unknown) {
  return text(typeof e === "string" ? e : String(e), true);
}

export function isAssistantAgent(callerAgentId: string | null): boolean {
  const sessionId = callerAgentId
    ? appState.agents.get(callerAgentId)?.sessionId
    : null;

  return isAssistantSession(sessionId);
}

/** `/sessions/:id/git` → `/sessions/:sessionId/git`: a pattern, never ids. */
export function routePattern(route: string): string {
  const [path] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  const idAfter = new Set([
    "automations",
    "blueprints",
    "compare",
    "proposals",
    "sessions",
    "teammates",
  ]);

  return `/${parts
    .map((part, i) =>
      i > 0 && idAfter.has(parts[i - 1]) && !/^[a-z-]+$/.test(part)
        ? ":id"
        : part,
    )
    .join("/")}`;
}

const repoRootArg = z
  .string()
  .optional()
  .describe(
    "The project's path, from list_projects. Required for the project and user_project scopes.",
  );

export function registerAssistantTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  if (!isAssistantAgent(callerAgentId)) {
    return;
  }

  server.tool(
    "get_settings",
    "Read the current values of one settings scope. Unset keys are absent and use their default.",
    { scope: AssistantSettingScope, repo_root: repoRootArg },
    ({ scope, repo_root }) => {
      try {
        return text(JSON.stringify(readSettings(scope, repo_root), null, 2));
      } catch (e) {
        return failure(e);
      }
    },
  );

  server.tool(
    "update_settings",
    "Change settings in one scope. Only keys from the settings catalog; null resets a key to its default. Lists and objects are replaced whole, so read them first. The user sees the change with an Undo button.",
    {
      scope: AssistantSettingScope,
      patch: z
        .record(z.string(), z.unknown())
        .describe("Keys to change and their new values."),
      repo_root: repoRootArg,
    },
    ({ scope, patch, repo_root }) => {
      try {
        return text(changeResult(updateSettings(scope, patch, repo_root)));
      } catch (e) {
        return failure(e);
      }
    },
  );

  server.tool(
    "navigate",
    "Take the user to a screen in the Argus app they're talking to you from, only when they ask to go to or see one. To point at something you made or started, put its `argus://` link in your reply instead. `route` is a path from the routing doc, e.g. `/automations`, `/usage/limits` or `/settings/keyboard` (a Settings page).",
    {
      route: z
        .string()
        .describe("The screen's path, starting with `/`, without `argus://`."),
    },
    ({ route }) => {
      const path = route.trim().replace(/^argus:\/\//, "/");
      if (!path.startsWith("/")) {
        return text("A route starts with `/`, like `/automations`.", true);
      }
      emitHostEvent("assistant:navigate", {
        route: path.replace(/^\/+/, "/"),
        client: assistantClient(),
        device_id: assistantDeviceId(),
      });
      telemetryCapture("assistant_navigated", {
        route_pattern: routePattern(path),
        targeted: assistantDeviceId() !== null,
      });

      return text(`Showing ${path}.`);
    },
  );

  server.tool(
    "search_docs",
    "Search Argus's documentation. Returns the best-matching sections with their file, so you can Read the whole doc.",
    { query: z.string().describe("What the user wants to know, in words.") },
    ({ query }) => {
      const hits = searchDocs(query);

      return text(
        hits.length
          ? hits
              .map((h) => `## ${h.heading}\n${h.file}\n\n${h.snippet}`)
              .join("\n\n")
          : "No doc section matches. Try other words, or list the docs in your prompt.",
      );
    },
  );

  registerAssistantWorkTools(server);
}
