/**
 * Accepting a proposal: turn it into a worktree session with an agent already
 * working on it — or, when it is about an existing branch, hand it to the
 * session on that branch (see `landing.ts`).
 *
 * This is the landing for both paths. A human pressing Start in the inbox and
 * the autonomy gate in `automation/autoStart.ts` come through here; only the
 * resulting status and the brief differ. The gate itself lives upstream — by
 * the time we are here the decision has been made.
 */

import type { Proposal, ProposalStartStage } from "./models";
import type { AgentInfo } from "../../agent/models";
import { emitHostEvent } from "@argus/host/bus";
import { info } from "@argus/host/logger";
import { appState } from "../../../state";
import { sendAgentMessage, startAgent } from "../../agent/agentService";
import { ensureRepoRegistered } from "../../mcp/projects";
import { createSession } from "../../session/manager";
import {
  DEFAULT_RUNNER_ID,
  type Session,
  sessionRunnerId,
} from "../../session/models";
import { setSessionClaudeAccount } from "../../session/sessionOps";
import { waitForSessionReady } from "../../session/waitForReady";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { accountPinState } from "../accountPin";
import { resolvePolicy } from "../autonomy";
import { effectiveRunSettings } from "../effectiveSettings";
import { getAutomation } from "../manager";
import {
  adoptAutomationSession,
  automationOwningSession,
  recordAutomationSession,
} from "../ownedSessions";
import { resolveProposalLanding } from "./landing";
import { requireProposal, updateProposal } from "./manager";
import { readableStartError } from "./startError";

export interface AcceptProposalResult {
  proposal: Proposal;
  session_id: string;
  agent_id: string;
}

export interface AcceptProposalOptions {
  /** `auto_started` when the autonomy gate opened it, not a human. */
  status?: "accepted" | "auto_started";
  /**
   * What the user added on the way in — "mostly right, but do X instead".
   * Ends the brief, so it is the last thing the agent reads.
   */
  note?: string;
}

export async function acceptProposal(
  proposalId: string,
  options: AcceptProposalOptions = {},
): Promise<AcceptProposalResult> {
  const status = options.status ?? "accepted";
  const note = options.note?.trim() || null;
  const proposal = requireProposal(proposalId);
  if (proposal.session_id) {
    throw `Proposal already started in session ${proposal.session_id}`;
  }
  if (proposal.start_stage) {
    throw "This proposal is already starting.";
  }
  if (proposal.cta && proposal.cta.kind !== "start_session") {
    throw `This proposal asks you to "${proposal.cta.label}", not to start a session.`;
  }
  const repoRoot = proposal.repo_root;
  if (!repoRoot) {
    throw "This proposal has no project to work in.";
  }

  ensureRepoRegistered(repoRoot);

  // The work was thought up by an agent on the automation's runner, so it is
  // carried on here too — for the human-Accept path as much as the gated one.
  const automation = getAutomation(proposal.automation_id);
  const settings = automation ? effectiveRunSettings(automation) : null;

  let stage: ProposalStartStage = "creating_worktree";
  updateProposal(proposal.id, { start_stage: stage, start_error: null });

  try {
    const landing = await resolveProposalLanding(proposal);
    if (landing.kind === "existing_session") {
      stage = "starting_agent";
      const result = await handToSession(proposal, landing.session, {
        status,
        note,
      });
      telemetryCapture("proposal_started", {
        landed: landing.kind,
        auto_started: status === "auto_started",
      });

      return result;
    }

    const existingBranch =
      landing.kind === "existing_branch" ? landing.branch : null;
    const session = await createSession(
      repoRoot,
      existingBranch ?? (proposal.title || "Proposal"),
      proposal.summary,
      existingBranch !== null,
      undefined,
      { runner: settings?.runner ?? null, model: settings?.model ?? null },
      {
        awaitWorktreeReady: true,
        // A human clicking Accept started this session themselves, so it
        // belongs on the normal drive; only the unattended path is automation
        // traffic.
        worktreePurpose: status === "auto_started" ? "automation" : "user",
      },
    );
    emitSessionCreated(session);
    // The proposal's work likely needs the same account-only MCPs as its run.
    const pin = settings?.claude_account_id ?? null;
    if (
      pin &&
      sessionRunnerId(session) === DEFAULT_RUNNER_ID &&
      accountPinState(pin) === "ok"
    ) {
      setSessionClaudeAccount(session.id, pin);
    }

    // Claim the session before its agent can run: the shell guard resolves
    // the automation through this link, so a gap here is a window in which an
    // auto-started agent is unconstrained.
    if (status === "auto_started") {
      recordAutomationSession(
        proposal.automation_id,
        proposal.run_id,
        session.id,
      );
    }
    stage = "setting_up";
    updateProposal(proposal.id, {
      session_id: session.id,
      accepted_note: note,
      start_stage: stage,
    });

    await waitForSessionReady(session.id);

    stage = "starting_agent";
    updateProposal(proposal.id, { start_stage: stage });
    const prompt = buildPrompt(proposal, status, note, {
      branch: existingBranch,
      mayPush: Boolean(
        automation &&
        resolvePolicy(automation, repoRoot).guardrails
          .push_to_existing_branches,
      ),
    });
    const agent = await startBriefedAgent(session.id, prompt);

    const updated = updateProposal(proposal.id, {
      status,
      session_id: session.id,
      agent_id: agent.agent_id,
      start_stage: null,
    });
    info(`Proposal ${proposal.id} ${status} into session ${session.id}`);
    telemetryCapture("proposal_started", {
      landed: landing.kind,
      auto_started: status === "auto_started",
    });

    return {
      proposal: updated,
      session_id: session.id,
      agent_id: agent.agent_id,
    };
  } catch (e) {
    // Release the proposal so it can be started again once the cause is
    // fixed; a session that got as far as existing stays behind showing why.
    updateProposal(proposal.id, {
      session_id: null,
      accepted_note: null,
      start_stage: null,
      start_error: readableStartError(e),
    });
    telemetryCapture("proposal_start_failed", { stage });
    throw e;
  }
}

/**
 * Give the proposal to the session that already has its branch checked out —
 * usually the one that opened the PR — rather than a second worktree on it.
 */
async function handToSession(
  proposal: Proposal,
  session: Session,
  {
    status,
    note,
  }: { status: "accepted" | "auto_started"; note: string | null },
): Promise<AcceptProposalResult> {
  // The session is someone's own: claim it as adopted so the ladder, the
  // concurrency cap and automation cleanup all keep their hands off it. No
  // run id, so its agents' spend is not billed to the run.
  if (status === "auto_started" && !automationOwningSession(session.id)) {
    adoptAutomationSession(session.id, {
      automationId: proposal.automation_id,
      runId: null,
    });
  }
  updateProposal(proposal.id, {
    session_id: session.id,
    accepted_note: note,
    start_stage: "starting_agent",
  });

  const prompt = buildPrompt(proposal, status, note);
  const live = liveSessionAgent(session.id);
  let agentId: string;
  if (live) {
    // Lazy: the conversation actions reach back here through the MCP server.
    const { submitAgentMessage } =
      await import("../../agent/conversation/actions");
    // Behind whatever it is doing now, never into the middle of it.
    await submitAgentMessage(
      live,
      { text: prompt, author: "Automation" },
      { whenBusy: "after_turn" },
    );
    agentId = live;
  } else {
    agentId = (await startBriefedAgent(session.id, prompt)).agent_id;
  }

  const updated = updateProposal(proposal.id, {
    status,
    session_id: session.id,
    agent_id: agentId,
    start_stage: null,
  });
  info(`Proposal ${proposal.id} ${status} into existing session ${session.id}`);

  return { proposal: updated, session_id: session.id, agent_id: agentId };
}

/** The session's newest live top-level agent. */
function liveSessionAgent(sessionId: string): string | null {
  const live = [...appState.agents.values()]
    .filter(
      (a) =>
        a.sessionId === sessionId &&
        a.status !== "stopped" &&
        a.status !== "error",
    )
    .sort(
      (a, b) =>
        Number(a.parentAgentId !== null) - Number(b.parentAgentId !== null) ||
        b.createdAt - a.createdAt,
    );

  return live[0]?.agentId ?? null;
}

/** Start an agent in the session and hand it the brief, visibly. */
async function startBriefedAgent(
  sessionId: string,
  prompt: string,
): Promise<AgentInfo> {
  const agent = await startAgent(sessionId);

  // Backend-initiated spawns are invisible to the UI without this — the
  // renderer never subscribes to the agent's channels otherwise.
  emitHostEvent("agent:started", {
    agent_id: agent.agent_id,
    session_id: agent.session_id,
    status: agent.status,
    parent_agent_id: agent.parent_agent_id,
    created_at: agent.created_at,
    initial_prompt: prompt,
    model: agent.model,
  });
  sendAgentMessage(agent.agent_id, prompt);
  // The renderer only draws user bubbles for sends it made itself.
  emitHostEvent(`agent:remote-message:${agent.agent_id}`, {
    message: prompt,
    author: "Automation",
  });

  return agent;
}

function emitSessionCreated(session: Session): void {
  emitHostEvent("session:created", { ...session });
}

/** The proposal, restated as the agent's brief. */
function buildPrompt(
  proposal: Proposal,
  status: "accepted" | "auto_started",
  note: string | null,
  existing: { branch: string | null; mayPush: boolean } = {
    branch: null,
    mayPush: false,
  },
): string {
  const lines = [
    `# ${proposal.title}`,
    "",
    proposal.summary,
    "",
    "## Why this was proposed",
    "",
    proposal.rationale,
  ];

  if (proposal.source_ref) {
    lines.push(
      "",
      "## Source",
      "",
      `${proposal.source_ref.external_id} — ${proposal.source_ref.url}`,
    );
  }

  if (note) {
    // Last, and named as the user's: where the proposal and the note
    // disagree, the note is the one a human actually wrote.
    lines.push("", "## What the user added when they started this", "", note);
  }

  lines.push(
    "",
    "---",
    "",
    status === "auto_started"
      ? "This came from an Argus automation that started it on its own — no human has read it yet. Start by confirming the proposal still matches what the code and the source item actually say; if it does not, stop and say so rather than changing anything."
      : `This came from an Argus automation and a human accepted it. Start by confirming the proposal still matches what the code and the source item actually say; if it does not, say so before changing anything.${note ? " The note above is theirs and takes precedence over the proposal where the two disagree." : ""}`,
  );

  // An unattended session on someone's branch does not own it: the push guard holds it to this.
  if (status === "auto_started" && existing.branch) {
    lines.push(
      "",
      existing.mayPush
        ? `You are on "${existing.branch}", a branch that existed before this session. Push new commits on top of it; never force-push it or rewrite its history.`
        : `You are on "${existing.branch}", a branch that existed before this session. Commit your work on it and leave the push to the user — this automation needs "push to existing branches" in its guardrails to push it. Never force-push it or rewrite its history.`,
    );
  }

  return lines.join("\n");
}
