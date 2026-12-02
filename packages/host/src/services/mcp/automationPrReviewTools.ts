/**
 * `review_pull_request` and `merge_pull_request`: acting on anyone's pull
 * request in one named project, gated by the caller's autonomy in that repo.
 *
 * The shell can't be held per repo — a conversation's `gh` reaches every
 * project it looks after — so `gh pr review`/`gh pr merge` stay at the lowest
 * level across them, and these tools are how a per-project level is used.
 */

import type { PullRequestCheck } from "../github/prDetail";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { appState } from "../../state";
import { atLeastAutonomy, evaluateMerge } from "../automation/guardrails";
import {
  getPullRequestDetail,
  mergePullRequest,
  reviewPullRequest,
} from "../codeHost/pullRequests";
import { preferredRepoRef } from "../codeHost/repos";
import { isFrontDesk } from "../teammate/frontDeskId";
import { findTeammate } from "../teammate/registry";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { callerPolicy } from "./automationGuards";

type Tool = "merge" | "review";

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

/** Green when every check finished without failing; null while any still runs. */
export function checksClean(checks: PullRequestCheck[]): boolean | null {
  if (checks.length === 0) {
    return null;
  }
  const bad = new Set([
    "action_required",
    "cancelled",
    "failure",
    "startup_failure",
    "timed_out",
  ]);
  if (checks.some((c) => c.conclusion && bad.has(c.conclusion))) {
    return false;
  }

  return checks.every((c) => c.conclusion !== null) ? true : null;
}

function inScope(
  automation: { scope: { repo_roots: string[] }; teammate_id: string | null },
  repoRoot: string,
): boolean {
  const roots = automation.scope.repo_roots;
  if (roots.length > 0) {
    return roots.includes(repoRoot);
  }
  const teammate = findTeammate(automation.teammate_id);

  return teammate !== null && isFrontDesk(teammate);
}

export function registerAutomationPrReviewTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  /** The caller's policy in `repoRoot` and the repo's `owner/name`, or why not. */
  const prepare = async (repoRoot: string, minimum: "auto_merge" | "pr") => {
    if (!appState.repoRoots.has(repoRoot)) {
      return { error: `Not a project Argus knows: ${repoRoot}` };
    }
    const resolved = callerPolicy(callerAgentId, repoRoot);
    if (!resolved) {
      return { error: "Only available to automation runs and teammates." };
    }
    if (!inScope(resolved.automation, repoRoot)) {
      return { error: `Refused: ${repoRoot} is not one of your projects.` };
    }
    const { policy } = resolved;
    if (policy.disabledByProject) {
      return { error: "Refused: this project has you disabled." };
    }
    if (!atLeastAutonomy(policy.autonomy, minimum)) {
      return {
        error: `Refused: your autonomy in ${repoRoot} is "${policy.autonomy}"; this needs "${minimum}". Emit a proposal instead.`,
      };
    }
    const ref = await preferredRepoRef(repoRoot);
    const [owner, ...rest] = ref?.path.split("/") ?? [];
    if (!owner || rest.length === 0) {
      return { error: `${repoRoot} has no GitHub or GitLab remote.` };
    }

    return { policy, owner, repo: rest.join("/") };
  };

  const finish = async (tool: Tool, work: () => Promise<string>) => {
    try {
      const text = await work();
      telemetryCapture("automation_pull_request_acted", {
        tool,
        outcome: text.startsWith("Refused") ? "refused" : "done",
      });

      return textResult(text, text.startsWith("Refused"));
    } catch (e) {
      telemetryCapture("automation_pull_request_acted", {
        tool,
        outcome: "failed",
      });

      return textResult(typeof e === "string" ? e : String(e), true);
    }
  };

  server.tool(
    "review_pull_request",
    "Post a review on a pull request in one of your projects — approve, comment or request changes, with optional line comments. Anyone's pull request, not only your own. Needs autonomy 'pr' in that project.",
    {
      repo_root: z.string().describe("The project's absolute path."),
      number: z.number().int().positive().describe("The pull request number."),
      event: z.enum(["APPROVE", "COMMENT", "REQUEST_CHANGES"]),
      body: z.string().describe("The review summary. Markdown."),
      comments: z
        .array(
          z.object({
            path: z.string(),
            line: z.number().int().positive(),
            side: z.enum(["LEFT", "RIGHT"]).optional(),
            body: z.string().min(1),
          }),
        )
        .optional()
        .describe("Line comments on the diff."),
    },
    ({ repo_root, number, event, body, comments }) =>
      finish("review", async () => {
        const ready = await prepare(repo_root, "pr");
        if ("error" in ready) {
          return ready.error!;
        }
        await reviewPullRequest({
          owner: ready.owner,
          repo: ready.repo,
          number,
          event,
          body,
          comments: (comments ?? []).map((c) => ({
            ...c,
            side: c.side ?? "RIGHT",
          })),
        });

        return `Posted the review on #${number}.`;
      }),
  );

  server.tool(
    "merge_pull_request",
    "Merge a pull request in one of your projects — anyone's, not only your own. Needs autonomy 'auto_merge' in that project, and green CI when its guardrails require it. Approve it with review_pull_request first when the repo needs an approval.",
    {
      repo_root: z.string().describe("The project's absolute path."),
      number: z.number().int().positive().describe("The pull request number."),
      strategy: z
        .enum(["merge", "rebase", "squash"])
        .optional()
        .describe("Default squash."),
    },
    ({ repo_root, number, strategy }) =>
      finish("merge", async () => {
        const ready = await prepare(repo_root, "auto_merge");
        if ("error" in ready) {
          return ready.error!;
        }
        const detail = await getPullRequestDetail(
          ready.owner,
          ready.repo,
          number,
        );
        if (detail.merged || detail.state.toLowerCase() !== "open") {
          return `Refused: #${number} is not open.`;
        }
        if (detail.isDraft) {
          return `Refused: #${number} is a draft.`;
        }
        const decision = evaluateMerge({
          autonomy: ready.policy.autonomy,
          guardrails: ready.policy.guardrails,
          ciClean: checksClean(detail.checks),
        });
        if (!decision.allowed) {
          return `Refused: ${decision.reason}.`;
        }
        await mergePullRequest({
          owner: ready.owner,
          repo: ready.repo,
          number,
          strategy: strategy ?? "squash",
        });

        return `Merged #${number}.`;
      }),
  );
}
