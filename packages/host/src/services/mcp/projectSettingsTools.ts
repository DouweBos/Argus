/**
 * A project agent's tools for its own project's settings, so the agent that
 * builds a project (a blueprint's, say) can leave settings that fit it. Each
 * change returns the Assistant's change card, with Undo.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { appState } from "../../state";
import { settingsCatalog } from "../assistant/catalog";
import { readSettings, updateSettings } from "../assistant/settings";
import { changeResult } from "../assistant/undo";
import {
  automationRunForAgent,
  teammateThreadForAgent,
} from "./automationCaller";

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

/** The project the caller works in; null outside a project's own sessions. */
export function ownProjectOf(callerAgentId: string | null): string | null {
  if (!callerAgentId) {
    return null;
  }
  const sessionId = appState.agents.get(callerAgentId)?.sessionId;
  const session = sessionId ? appState.sessions.get(sessionId) : undefined;
  if (session?.kind !== "project_root" && session?.kind !== "worktree") {
    return null;
  }
  // Unattended chats: nobody is there to undo a change.
  if (
    automationRunForAgent(callerAgentId) ||
    teammateThreadForAgent(callerAgentId)
  ) {
    return null;
  }

  return appState.repoRoots.has(session.repo_root) ? session.repo_root : null;
}

export function registerProjectSettingsTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  if (!ownProjectOf(callerAgentId)) {
    return;
  }
  // Re-resolved per call: the agent can move to another session.
  const project = () => {
    const root = ownProjectOf(callerAgentId);
    if (!root) {
      throw "You're no longer in a project's session.";
    }

    return root;
  };

  server.tool(
    "get_project_settings",
    "Read this project's Argus settings (run commands, setup, worktree files and the rest) and every key you can set, with its type and description. Unset keys are absent and use their default.",
    {},
    () => {
      try {
        return text(
          JSON.stringify(
            {
              values: readSettings("project", project()),
              keys: settingsCatalog()
                .filter((e) => e.scope === "project")
                .map(({ key, type, description }) => ({
                  key,
                  type,
                  description,
                })),
            },
            null,
            2,
          ),
        );
      } catch (e) {
        return text(String(e), true);
      }
    },
  );

  server.tool(
    "update_project_settings",
    "Change this project's Argus settings so they fit the project: run commands for its dev servers, setup steps for new worktrees, files to copy into them. Only keys from get_project_settings; null resets a key. Lists and objects are replaced whole, so read them first. The user sees the change with an Undo button.",
    {
      patch: z
        .record(z.string(), z.unknown())
        .describe("Keys to change and their new values."),
    },
    ({ patch }) => {
      try {
        return text(
          changeResult(updateSettings("project", patch, project(), "agent")),
        );
      } catch (e) {
        return text(String(e), true);
      }
    },
  );
}
