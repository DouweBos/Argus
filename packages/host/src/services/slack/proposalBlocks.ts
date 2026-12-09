/**
 * The card a teammate's proposal becomes in its Slack thread: what it wants
 * to do, where, and Start / a project picker / Dismiss. Nothing starts until
 * an allowlisted member presses Start.
 */

import type { SlackBlock } from "./api";
import type { SessionLinks } from "./blocks";
import { projectName, projectToken } from "./blocks";
import { escapeText } from "./mrkdwn";

export const ACTION_PROPOSAL_START = "argus_proposal_start";
export const ACTION_PROPOSAL_DISMISS = "argus_proposal_dismiss";
/** Followed by `:<proposal id>`; the option's value is a project token. */
export const ACTION_PROPOSAL_PROJECT = "argus_proposal_project";

const SUMMARY_LIMIT = 1200;

export interface ProposalView {
  id: string;
  runId: string;
  title: string;
  summary: string;
  repoRoot: string | null;
  /** Still waiting for a person, and asks for a session. */
  startable: boolean;
}

function headline(p: ProposalView, speaker: string | null): SlackBlock {
  const summary =
    p.summary.length > SUMMARY_LIMIT
      ? `${p.summary.slice(0, SUMMARY_LIMIT)}…`
      : p.summary;
  const by = speaker ? `${escapeText(speaker)} proposes: ` : "Proposal: ";

  return {
    type: "section",
    text: {
      type: "mrkdwn",
      text: `*${by}${escapeText(p.title)}*${summary ? `\n${escapeText(summary)}` : ""}`,
    },
  };
}

function projectOption(root: string) {
  return {
    text: { type: "plain_text", text: projectName(root).slice(0, 75) },
    value: projectToken(root),
  };
}

export function proposalCard(opts: {
  proposal: ProposalView;
  speaker: string | null;
  projects: string[];
}): { text: string; blocks: SlackBlock[] } {
  const p = opts.proposal;
  const sorted = [...opts.projects]
    .sort((a, b) => projectName(a).localeCompare(projectName(b)))
    .slice(0, 100);
  const current = p.repoRoot && sorted.includes(p.repoRoot) ? p.repoRoot : null;
  const where = current
    ? `Project: *${escapeText(projectName(current))}*. Pick another below if that's wrong.`
    : "No project yet. Pick one below before you start.";
  const select: Record<string, unknown> = {
    type: "static_select",
    action_id: `${ACTION_PROPOSAL_PROJECT}:${p.id}`,
    placeholder: { type: "plain_text", text: "Pick a project" },
    options: sorted.map(projectOption),
  };
  if (current) {
    select.initial_option = projectOption(current);
  }

  return {
    text: `Proposal: ${p.title}`,
    blocks: [
      headline(p, opts.speaker),
      { type: "context", elements: [{ type: "mrkdwn", text: where }] },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            action_id: ACTION_PROPOSAL_START,
            style: "primary",
            text: { type: "plain_text", text: "Start" },
            value: p.id,
          },
          ...(sorted.length > 0 ? [select] : []),
          {
            type: "button",
            action_id: ACTION_PROPOSAL_DISMISS,
            text: { type: "plain_text", text: "Dismiss" },
            value: p.id,
          },
        ],
      },
    ],
  };
}

function linkLine(links: SessionLinks): string {
  const parts = [`<${links.app}|Open in Argus>`];
  if (links.web) {
    parts.push(`<${links.web}|Open in the browser>`);
  }

  return parts.join("  ·  ");
}

export function proposalStarted(opts: {
  proposal: ProposalView;
  speaker: string | null;
  by: string;
  repoRoot: string;
  links: SessionLinks;
}): { text: string; blocks: SlackBlock[] } {
  const text = `Started by ${escapeText(opts.by)} in *${escapeText(projectName(opts.repoRoot))}*`;

  return {
    text: `Started: ${opts.proposal.title}`,
    blocks: [
      headline(opts.proposal, opts.speaker),
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `${text}  ·  ${linkLine(opts.links)}` },
        ],
      },
    ],
  };
}

export function proposalDismissed(opts: {
  proposal: ProposalView;
  speaker: string | null;
  by: string;
}): { text: string; blocks: SlackBlock[] } {
  return {
    text: `Dismissed: ${opts.proposal.title}`,
    blocks: [
      headline(opts.proposal, opts.speaker),
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `Dismissed by ${escapeText(opts.by)}` },
        ],
      },
    ],
  };
}
