/**
 * MCP tools only an automation run's agent can see.
 *
 * Registration is bound to caller identity, not to a prompt: the tool exists
 * on the connection only when that connection's agent lives in an
 * `automation_host` session. An ordinary agent cannot call `emit_proposal`
 * or `emit_report` because they are not on its tool list at all.
 *
 * The inbox tools are scoped tighter still: a run reads and clears only its
 * own automation's proposals, so one automation can never decide for another.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import { autoStartIfAllowed } from "../automation/autoStart";
import { proposalClearingBlock } from "../automation/feedbackGuard";
import {
  createProposal,
  supersedeProposals,
} from "../automation/proposals/manager";
import { automationForAgent } from "../automation/sessionOwner";
import { isFrontDeskId } from "../teammate/frontDeskId";
import {
  proposalContextForAgent,
  isAutomationHostAgent,
  teammateThreadForAgent,
} from "./automationCaller";
import { registerAutomationGithubTools } from "./automationGithubTools";
import { registerAutomationInboxTools } from "./automationInboxTools";
import { registerAutomationMemoryTools } from "./automationMemoryTools";
import { registerAutomationPrReviewTools } from "./automationPrReviewTools";
import { registerAutomationPrTool } from "./automationPrTool";
import { registerAutomationReportTool } from "./automationReportTool";
import { registerFrontDeskTools } from "./frontDeskTools";
import { registerTeammateSelfTools } from "./teammateSelfTools";
import { callerOf, registerTeammateTools } from "./teammateTools";

export function registerAutomationTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  if (!isAutomationHostAgent(callerAgentId)) {
    // An agent in a session an automation started publishes and merges
    // through the same checked tools, since its shell may not merge.
    if (automationForAgent(callerAgentId)) {
      registerAutomationPrTool(server, callerAgentId);
      registerAutomationPrReviewTools(server, callerAgentId);
    }
    // A session agent or the Assistant asks the teammates a message mentions,
    // and a teammate's conversation hands off to another.
    if (callerOf(callerAgentId)) {
      registerTeammateTools(server, callerAgentId);
    }

    return;
  }

  registerAutomationPrTool(server, callerAgentId);
  registerAutomationPrReviewTools(server, callerAgentId);
  registerAutomationReportTool(server, callerAgentId);
  registerAutomationInboxTools(server, callerAgentId);
  registerAutomationMemoryTools(server, callerAgentId);
  registerTeammateTools(server, callerAgentId);
  const thread = teammateThreadForAgent(callerAgentId);
  if (thread) {
    // The front desk only routes: it gets the hand-off, never the tools that change a teammate.
    if (isFrontDeskId(thread.teammateId)) {
      registerFrontDeskTools(server, callerAgentId);
    } else {
      registerTeammateSelfTools(server, callerAgentId);
    }
  }
  registerAutomationGithubTools(server, callerAgentId);

  server.tool(
    "emit_proposal",
    "Propose one piece of work to the user. Call it once per item you want to put in front of them — never batch several items into one proposal, and never propose something you did not actually find in the data you were given. Proposals land in the user's inbox, where they either start a session from one or dismiss it. This does not start any work. An earlier run may already have proposed the same thing — check `list_open_proposals` and pass `supersedes` rather than adding a second copy of it.",
    {
      title: z
        .string()
        .describe(
          "One line, imperative, what should happen. e.g. 'Fix the null crash in SessionList'.",
        ),
      summary: z
        .string()
        .describe(
          "A few sentences: what the work is and what done looks like. Markdown.",
        ),
      confidence: z
        .number()
        .min(0)
        .max(1)
        .describe(
          "How sure you are this is worth doing and is well enough understood to act on. Be honest — an inflated number makes the whole inbox worth less.",
        ),
      rationale: z
        .string()
        .describe(
          "Why you ranked it where you did, citing what you actually saw (labels, age, who is blocked).",
        ),
      recommended_action: z
        .enum(["ignore", "needs_info", "review", "start_session"])
        .describe(
          "What you think should happen: 'start_session' to do the work, 'review' for a human read, 'needs_info' when the item is ambiguous, 'ignore' to note it and move on.",
        ),
      cta: z
        .object({
          kind: z
            .enum([
              "copy_command",
              "delete_branch",
              "delete_paths",
              "delete_session",
              "open_url",
              "start_session",
            ])
            .describe(
              "'start_session' when an agent should go and do the work in a worktree. 'open_url' when the next move is a human's — read a PR, request a review, reply on a ticket. 'delete_branch', 'delete_session' and 'delete_paths' clean something up: the user presses the button, Argus does the deleting, and none of them ever happens on your say-so alone. 'copy_command' when the fix is a shell command the user should run themselves and no other kind fits (deleting a simulator, pruning a package store): the button copies it for them to paste into a terminal, and Argus never runs it.",
            ),
          label: z
            .string()
            .describe(
              "Button text. Imperative and specific: 'Start', 'Open PR #6478', 'Delete the branch'.",
            ),
          url: z
            .string()
            .optional()
            .describe(
              "Where 'open_url' goes. Defaults to the source_ref url. Point it at whatever the user should actually look at, which is not always the item the proposal came from.",
            ),
          branch: z
            .string()
            .optional()
            .describe(
              "For 'delete_branch': the branch it clears, in the proposal's own repo_root — required, without it there is no button. For 'start_session': the existing branch the work belongs on, e.g. the head branch of the PR it fixes. Argus then hands the work to the session that has that branch checked out, or opens a session on it, instead of stacking a new branch on top. Omit it for new work.",
            ),
          force: z
            .boolean()
            .optional()
            .describe(
              "Use 'git branch -D' instead of '-d'. Only ask for it when you have established the commits exist somewhere else — a squash merge or a rebase leaves a branch unmergeable by ancestry but fully landed. Never as a shortcut past a '-d' that refused.",
            ),
          session_id: z
            .string()
            .optional()
            .describe(
              "Session a 'delete_session' retires. Required for that kind. Its branch is left alone — a branch worth deleting is its own proposal.",
            ),
          paths: z
            .array(z.string())
            .max(50)
            .optional()
            .describe(
              "Files and folders a 'delete_paths' removes for good (not to the Trash), absolute or '~/'-prefixed, at most 50. Required for that kind. Argus re-measures them when the button is pressed and refuses the whole action if any path is outside home, is home or a top-level folder of it, contains '..', is or resolves through a symlink to somewhere off-limits, is under ~/.ssh, ~/.claude, ~/Documents, ~/Desktop, ~/Pictures, ~/Library/Keychains, ~/Library/Messages, iCloud Drive, a Photos library or ~/.argus (bar build output inside a worktree slot and ~/.argus/automation-runs), is a .env file or inside a .git folder, is a whole checkout (use 'delete_session'), changed in the last 24 hours, or needs sudo. So name rebuildable output only, and say in the summary how it comes back.",
            ),
          command: z
            .string()
            .optional()
            .describe(
              "The shell command a 'copy_command' copies, exactly as the user should paste it, one line or several. Required for that kind. Show it here rather than in the summary: the card shows it in a code block beside the button. Say in the summary what it frees or fixes and how it comes back.",
            ),
        })
        .optional()
        .describe(
          "The single action you are asking for. Omit it when there is nothing to do but read the proposal and dismiss it — but a proposal with no action is one the user can only dismiss, so ask yourself whether it belongs in the report instead.",
        ),
      source_ref: z
        .object({
          source_id: z.string().describe("Signal source id, e.g. 'github'."),
          external_id: z
            .string()
            .describe("Id within that source, e.g. 'acme/app#412'."),
          url: z.string().describe("Link a human can open."),
        })
        .optional()
        .describe(
          "The work item this proposal came from. Pass it through verbatim from the item you were given.",
        ),
      repo_root: z
        .string()
        .optional()
        .describe(
          "Absolute path of the project the work would happen in. Required for the user to be able to start a session from this proposal — use the work item's repo_root when it has one.",
        ),
      supersedes: z
        .array(z.string())
        .optional()
        .describe(
          "Ids of this automation's still-waiting proposals that this one replaces, from `list_open_proposals`. They leave the inbox pointing at this proposal, so the user decides once instead of on three copies of the same thing. Only pass ids covering the same work — a proposal about something else is not superseded, it is withdrawn or left alone.",
        ),
    },
    async ({
      title,
      summary,
      confidence,
      rationale,
      recommended_action,
      cta,
      source_ref,
      repo_root,
      supersedes,
    }) => {
      const context = proposalContextForAgent(callerAgentId);
      if (!context) {
        return {
          content: [
            {
              type: "text" as const,
              text: "emit_proposal is only available to automation runs and teammates.",
            },
          ],
          isError: true,
        };
      }

      // A feedback turn may only add. Refused before anything is written, so
      // the run retries with the supersede dropped rather than half-applied.
      const clearingBlock = supersedes?.length
        ? proposalClearingBlock(context.runId)
        : null;
      if (clearingBlock) {
        return {
          content: [{ type: "text" as const, text: clearingBlock }],
          isError: true,
        };
      }

      const created = createProposal({
        run_id: context.runId,
        automation_id: context.automationId,
        title,
        summary,
        confidence,
        rationale,
        recommended_action,
        cta: cta ?? null,
        source_ref: source_ref ?? null,
        repo_root: repo_root ?? null,
      });

      // Clearing the ones it replaces happens before the gate: what the run
      // needs back is what the inbox now holds, gate decision included.
      const superseded = supersedes?.length
        ? supersedeProposals(supersedes, created)
        : [];

      // The gate. Every rung, threshold and cap is decided in Node from
      // persisted state — a playbook instructing the agent to start work
      // regardless changes nothing about what happens on this line.
      const { proposal, decision } = autoStartIfAllowed(created);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                proposal_id: proposal.id,
                title: proposal.title,
                link: argusLink.proposal(proposal.id),
                status: proposal.status,
                cta: proposal.cta,
                gate: decision.reason,
                superseded,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
