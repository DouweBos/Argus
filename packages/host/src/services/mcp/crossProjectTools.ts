/**
 * Cross-project sessions from the Argus MCP tools: `create_session`'s
 * `linked_projects` and `link_session_project`, both on the composer's path.
 */

import type { Session } from "../session/models";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import { appState } from "../../state";
import { sessionName } from "../agent/agentName";
import {
  makeCrossProjectSession,
  type CrossProjectFailure,
} from "../session/crossProject";
import {
  automationSessionToolBlock,
  automationWorkBlock,
  recordAutomationSessionForCaller,
} from "./automationGuards";
import { collectAllProjects } from "./projectDiscovery";
import { sessionProjectPathArg } from "./spawnArgs";

type ResolveSession = (
  idOrBranch: string,
  projectPath: string,
  callerAgentId: string | null,
) => Promise<Session | null>;

export const linkedProjectsArg = z
  .array(z.string())
  .optional()
  .describe(
    "Other projects (absolute paths from list_projects or your related projects) this change also spans. Makes it one cross-project session: each gets a worktree on the session's branch, set up by its own project settings, and the agent works in all of them. Prefer this over separate sessions when the repos change together.",
  );

function text(body: string, isError = false) {
  return {
    content: [{ type: "text" as const, text: body }],
    ...(isError ? { isError: true } : {}),
  };
}

/** Why the caller may not link these projects, or null: unknown projects, or an automation's ladder in any of them. */
export function linkProjectsBlock(
  callerAgentId: string | null,
  repoRoots: string[],
): string | null {
  const known = new Set(collectAllProjects().map((p) => p.path));
  const unknown = repoRoots.filter((root) => !known.has(root));
  if (unknown.length > 0) {
    return `Unknown project: ${unknown.join(", ")}. Use a path from list_projects.`;
  }
  for (const root of repoRoots) {
    const blocked = automationWorkBlock(callerAgentId, root);
    if (blocked) {
      return `${blocked} (${root})`;
    }
  }

  return null;
}

/** Link the projects to the caller's session and claim their worktrees for its automation, if any. */
export async function linkProjectsForCaller(
  callerAgentId: string | null,
  sessionId: string,
  repoRoots: string[],
): Promise<{ session: Session; failed: CrossProjectFailure[] }> {
  const result = await makeCrossProjectSession(sessionId, repoRoots, "agent");
  for (const linked of result.session.linked_repos ?? []) {
    recordAutomationSessionForCaller(callerAgentId, linked.session_id);
  }

  return result;
}

/** The linked repos as a tool result reports them. */
export function linkedReposPayload(session: Session) {
  return (session.linked_repos ?? []).map((r) => ({
    project_path: r.repo_root,
    session_id: r.session_id,
    worktree_path: r.worktree_path,
    branch: r.branch,
  }));
}

export function registerCrossProjectTools(
  server: McpServer,
  callerAgentId: string | null,
  resolveSession: ResolveSession,
): void {
  server.tool(
    "link_session_project",
    "Add other projects to an existing session, making it a cross-project session (what linking a project in the composer does): each gets a worktree on the session's branch name, set up by its own project settings, and the session's idle agents restart with those worktrees opened beside their working directory and listed in their prompt. Use this when the work turns out to need another repository (e.g. a related project) as part of the same change, instead of creating a separate session there. Each repository still commits, merges and opens its pull request on its own.",
    {
      session: z
        .string()
        .optional()
        .describe(
          "Session ID or branch name. Defaults to your own session; only set it for another session.",
        ),
      project_path: sessionProjectPathArg
        .optional()
        .describe(
          "Project the session belongs to. Only needed with `session`; use the project_path from your system prompt.",
        ),
      projects: z
        .array(z.string())
        .min(1)
        .describe(
          "Absolute paths of the projects to link, from list_projects or your related projects.",
        ),
    },
    async ({ session, project_path, projects }) => {
      const own = callerAgentId
        ? appState.agents.get(callerAgentId)?.sessionId
        : undefined;
      let target: Session | null | undefined;
      if (session) {
        const root =
          project_path ??
          (own ? appState.sessions.get(own)?.repo_root : undefined);
        target = root
          ? await resolveSession(session, root, callerAgentId)
          : null;
      } else {
        target = own ? appState.sessions.get(own) : undefined;
      }
      if (!target) {
        return text(
          session
            ? `Session not found: ${session}`
            : "No session of yours to link to — pass `session` and `project_path`.",
          true,
        );
      }
      // A linked repo's session links through its primary.
      const primary = target.cross_project_of
        ? appState.sessions.get(target.cross_project_of)
        : target;
      if (!primary) {
        return text("This session's cross-project session is gone.", true);
      }
      const blocked =
        automationSessionToolBlock(
          callerAgentId,
          primary,
          "link_session_project",
        ) ?? linkProjectsBlock(callerAgentId, projects);
      if (blocked) {
        return text(blocked, true);
      }

      try {
        const { session: linked, failed } = await linkProjectsForCaller(
          callerAgentId,
          primary.id,
          projects,
        );

        return text(
          JSON.stringify(
            {
              session_id: linked.id,
              name: sessionName(linked),
              branch: linked.branch,
              path: linked.path,
              linked_projects: linkedReposPayload(linked),
              ...(failed.length > 0 ? { failed } : {}),
              link: argusLink.session(linked.id),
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
}
