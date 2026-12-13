/**
 * `open_session_pr` — the only way an automation run may push.
 *
 * The post-conditions live here rather than at proposal time because what a
 * branch actually touched is only knowable once it exists: `max_files_changed`
 * and `path_denylist` are checked against the session's real `git status`
 * immediately before the push.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { evaluatePush } from "../automation/guardrails";
import { sessionChangedPaths } from "../automation/pushGuard";
import { createPullRequest } from "../codeHost/pullRequests";
import { pullRequestLink } from "../codeHost/remoteUrl";
import { ownSessionBranch } from "../session/models";
import { pushSessionBranch } from "../session/sessionOps";
import {
  automationSessionToolBlock,
  callerPolicy,
  sessionById,
} from "./automationGuards";

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

export function registerAutomationPrTool(
  server: McpServer,
  callerAgentId: string | null,
): void {
  server.tool(
    "open_session_pr",
    "Push a session's branch and open a draft pull request for it. Only available to automation runs, and only when this automation's autonomy reaches 'pr'. The session's changes are checked against the guardrails first — too many files, or a file under a denied path, and the push is refused.",
    {
      session_id: z
        .string()
        .describe("Session id returned by create_session or spawn_agent."),
      title: z.string().describe("Pull request title. One line, imperative."),
      body: z
        .string()
        .describe("Pull request body. Markdown. Say what changed and why."),
    },
    async ({ session_id, title, body }) => {
      const session = sessionById(session_id);
      if (!session) {
        return textResult(`Session not found: ${session_id}`, true);
      }

      const resolved = callerPolicy(callerAgentId, session.repo_root);
      if (!resolved) {
        return textResult(
          "open_session_pr is only available to automation runs.",
          true,
        );
      }

      const notOwn = automationSessionToolBlock(
        callerAgentId,
        session,
        "open_session_pr",
      );
      if (notOwn) {
        return textResult(notOwn, true);
      }
      if (
        !ownSessionBranch(session) &&
        !resolved.policy.guardrails.push_to_existing_branches
      ) {
        return textResult(
          `Refused: "${session.branch}" existed before this session, so this automation did not create it. Commit on it and leave the push to the user, or turn on "push to existing branches" in its guardrails.`,
          true,
        );
      }
      const changedPaths = await sessionChangedPaths(session);
      if (changedPaths === null) {
        return textResult(
          `Refused: could not compare the branch with "${session.base_branch || "main"}".`,
          true,
        );
      }

      const decision = evaluatePush({
        autonomy: resolved.policy.autonomy,
        guardrails: resolved.policy.guardrails,
        changedPaths,
      });
      if (!decision.allowed) {
        return textResult(`Refused: ${decision.reason}.`, true);
      }

      try {
        await pushSessionBranch(session.id);
        const pr = await createPullRequest({
          repoRoot: session.path,
          title,
          body,
          base: session.base_branch ?? "main",
          head: session.branch,
          draft: true,
        });

        return textResult(
          JSON.stringify(
            {
              pr_url: pr.url,
              pr_number: pr.number,
              link: pullRequestLink(pr.url),
            },
            null,
            2,
          ),
        );
      } catch (e) {
        return textResult(typeof e === "string" ? e : String(e), true);
      }
    },
  );
}
