import type { ProposalCleanupResult } from "@argus/remote-protocol";

/**
 * Proposals — the unit Argus puts in front of you.
 *
 * A run's agent emits them through the `emit_proposal` MCP tool; they land in
 * the inbox and you either start one, mark it done once you have handled it
 * yourself, or dismiss it. In P2 every proposal is
 * `pending`: the autonomy ladder that can turn one into `auto_started` arrives
 * with the guardrail gate.
 *
 * A later run can also clear one it raised itself — `superseded` when it
 * re-proposes the same work, `withdrawn` when the signal behind it is gone —
 * so an inbox nobody emptied does not fill up with the same thing daily.
 */

export type { ProposalCleanupResult };

export type ProposalStatus =
  | "accepted"
  | "auto_started"
  | "dismissed"
  | "pending"
  /** The user did what it asked, outside Argus. Agreement, not rejection. */
  | "resolved"
  | "superseded"
  | "withdrawn";

/**
 * What the proposal's primary button does. `start_session` spins up a
 * worktree; `open_url` sends the user somewhere; the `delete_` kinds carry
 * out the cleanup the run argued for, which is destructive and so is always
 * confirmed before it runs.
 */
export type ProposalCtaKind =
  | "copy_command"
  | "delete_branch"
  | "delete_paths"
  | "delete_session"
  | "open_url"
  | "start_session";

/**
 * The one action the proposal is asking for, as rendered in the inbox.
 *
 * Flat rather than a union per kind: it is persisted JSON, mirrored in the
 * wire protocol and in the renderer's types, and every field is null for the
 * kinds that do not use it.
 */
export interface ProposalCta {
  kind: ProposalCtaKind;
  /** Button text, written by the run: "Start", "Open PR #6478". */
  label: string;
  /** Where `open_url` goes. Null for every other kind. */
  url: string | null;
  /**
   * Branch a `delete_branch` clears, or the existing branch (a PR's head) a
   * `start_session` continues on, in the proposal's own project.
   */
  branch: string | null;
  /** `git branch -D` rather than `-d`. Only ever what the run asked for. */
  force: boolean;
  /** Session a `delete_session` retires. Its branch is left alone. */
  session_id: string | null;
  /** What a `delete_paths` removes, as the run wrote them (absolute or `~/`). */
  paths: string[] | null;
  /** What a `copy_command` copies. Absent on CTAs stored before it existed. */
  command?: string | null;
}

export type ProposalAction =
  | "ignore"
  | "needs_info"
  | "review"
  | "start_session";

/** Where the proposal came from, when it maps to an external work item. */
export interface ProposalSourceRef {
  source_id: string;
  external_id: string;
  url: string;
}

/** Where a start is while it builds the session, in order. */
export type ProposalStartStage =
  | "creating_worktree"
  | "setting_up"
  | "starting_agent";

export interface Proposal {
  id: string;
  run_id: string;
  automation_id: string;
  title: string;
  summary: string;
  /** 0..1, self-reported by the agent. */
  confidence: number;
  rationale: string;
  recommended_action: ProposalAction;
  /** Primary action. Null when the only thing to do is read it and dismiss. */
  cta: ProposalCta | null;
  source_ref: ProposalSourceRef | null;
  repo_root: string | null;
  status: ProposalStatus;
  /** Set once the proposal is started — the session doing the work. */
  session_id: string | null;
  /** The agent working it, once it is running. */
  agent_id: string | null;
  /** Non-null only while a start is in flight. */
  start_stage: ProposalStartStage | null;
  /** Why the last start failed, readable. Cleared when a start begins. */
  start_error: string | null;
  /** Why it was dismissed. The training signal; kept verbatim. */
  dismissed_reason: string | null;
  /** What the user said when they marked it done. Kept verbatim. */
  resolved_note: string | null;
  /** When the user marked it done. Null while nobody has. */
  resolved_at: number | null;
  /** What the user added when they started it. Goes into the agent's brief. */
  accepted_note: string | null;
  /**
   * The user wants this proposal reworked rather than started or dismissed.
   * Kept verbatim and handed to the next run, which supersedes it with a
   * better one. Null once a run has been asked.
   */
  revision_request: string | null;
  /** When the revision was asked for, so a stale ask is visible as stale. */
  revision_requested_at: number | null;
  /**
   * Why a later run cleared it, in the run's words. Separate from
   * `dismissed_reason` so calibration keeps quoting the user, not the machine.
   */
  cleared_reason: string | null;
  /** When a later run cleared it. Null while nobody has. */
  cleared_at: number | null;
  /** The proposal that replaced this one, for `superseded`. */
  superseded_by: string | null;
  /** What a `delete_paths` cleanup freed. Null for everything else. */
  cleanup_result: ProposalCleanupResult | null;
  created_at: number;
}

/** What `emit_proposal` accepts. */
export interface CreateProposalInput {
  run_id: string;
  automation_id: string;
  title: string;
  summary: string;
  confidence: number;
  rationale: string;
  recommended_action: ProposalAction;
  /** Omit to let Argus derive one from the action and the source ref. */
  cta?: ProposalCtaInput | null;
  source_ref?: ProposalSourceRef | null;
  repo_root?: string | null;
}

/** A proposal a run cleared, and why — what the tools hand back. */
export interface ClearedProposal {
  id: string;
  title: string;
  status: Extract<ProposalStatus, "superseded" | "withdrawn">;
  reason: string | null;
}

/** What `emit_proposal` accepts for the CTA — every target optional. */
export interface ProposalCtaInput {
  kind: ProposalCtaKind;
  label: string;
  url?: string | null;
  branch?: string | null;
  force?: boolean;
  session_id?: string | null;
  paths?: string[] | null;
  command?: string | null;
}
