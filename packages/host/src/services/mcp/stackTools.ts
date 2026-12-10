/**
 * `session_stack`: the branch stack a session's checkout belongs to, so an
 * agent can switch layers with `git checkout` instead of asking for sessions.
 */

import type { Session } from "../session/models";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readSessionStack } from "../session/stackDetect";
import { sessionProjectPathArg } from "./spawnArgs";

type ResolveSession = (
  idOrBranch: string,
  projectPath: string,
  callerAgentId: string | null,
) => Promise<Session | null>;

function text(body: string, isError = false) {
  return {
    content: [{ type: "text" as const, text: body }],
    ...(isError ? { isError: true } : {}),
  };
}

export function registerStackTools(
  server: McpServer,
  callerAgentId: string | null,
  resolveSession: ResolveSession,
): void {
  server.tool(
    "session_stack",
    "The stack of branches a session's checkout belongs to, bottom layer first: each layer's branch, parent, base commit, commit count, pull request and health (`needs_restack` — rebase it onto its parent; `parent_merged` — its parent landed, so rebase onto the trunk and retarget its PR). One session holds the whole stack: switch layers with `git checkout <layer>`, start one with `git checkout -b` on top. Diff the whole stack or one layer with `session_diff` scope `stack` / `layer`. Returns `{\"stack\": null}` when the branch stands alone.",
    {
      session: z
        .string()
        .default("current")
        .describe(
          "Session ID, branch name, or display name; defaults to yours",
        ),
      project_path: sessionProjectPathArg,
    },
    async ({ session, project_path }) => {
      const ws = await resolveSession(session, project_path, callerAgentId);
      if (!ws) {
        return text(`Session not found: ${session}`, true);
      }
      try {
        const stack = await readSessionStack(ws.id);

        return text(JSON.stringify({ session_id: ws.id, stack }, null, 2));
      } catch (e) {
        return text(String(e), true);
      }
    },
  );
}
