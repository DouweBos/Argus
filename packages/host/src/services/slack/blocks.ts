/**
 * The Block Kit messages Argus posts in a thread. Kept pure so the wording and
 * the action ids live in one place the tests can read.
 */

import type { SlackBlock } from "./api";
import type { TeammateThreadFailure } from "../teammate/failure";
import { createHash } from "node:crypto";
import path from "node:path";
import { escapeText } from "./mrkdwn";
import { ACTIVITY_LABEL, type Activity, FINAL_ACTIVITIES } from "./progress";

export const ACTION_PICK_PROJECT = "argus_pick_project";
export const ACTION_ALLOW = "argus_permission_allow";
export const ACTION_DENY = "argus_permission_deny";
export const ACTION_RESUME = "argus_resume_thread";
export const ACTION_DELETE_SESSION = "argus_delete_session";
export const ACTION_LEAVE_THREAD = "argus_leave_thread";

export interface SessionLinks {
  app: string;
  web: string | null;
}

function linkLine(links: SessionLinks): string {
  const parts = [`<${links.app}|Open in Argus>`];
  if (links.web) {
    parts.push(`<${links.web}|Open in the browser>`);
  }

  return parts.join("  ·  ");
}

export function projectName(repoRoot: string): string {
  return path.basename(repoRoot) || repoRoot;
}

/** A project's button value: a short hash, so no path goes back to Slack. */
export function projectToken(repoRoot: string): string {
  return createHash("sha256").update(repoRoot).digest("hex").slice(0, 16);
}

/** What deleting a finished session would lose, for the button's confirm text. */
export interface SessionDeletion {
  sessionId: string;
  /** Uncommitted files in the worktree. */
  uncommitted: number;
  /** Commits not in the base branch; the branch is kept, so they stay. */
  unmerged: number;
}

export function deletionWarning(d: SessionDeletion): string {
  const parts: string[] = [];
  if (d.uncommitted > 0) {
    parts.push(
      `${d.uncommitted} uncommitted ${d.uncommitted === 1 ? "change is" : "changes are"} lost.`,
    );
  }
  if (d.unmerged > 0) {
    parts.push(
      `${d.unmerged} ${d.unmerged === 1 ? "commit isn't" : "commits aren't"} merged yet; the branch keeps ${d.unmerged === 1 ? "it" : "them"}.`,
    );
  }

  return [
    "Its worktree is removed and its agents stop. The branch is kept.",
    ...parts,
  ].join(" ");
}

function contextBlock(project: string, links: SessionLinks | null): SlackBlock {
  const context = [`*${escapeText(project)}*`];
  if (links) {
    context.push(linkLine(links));
  }

  return {
    type: "context",
    elements: [{ type: "mrkdwn", text: context.join("  ·  ") }],
  };
}

const LEAVE_BUTTON = {
  type: "button",
  action_id: ACTION_LEAVE_THREAD,
  text: { type: "plain_text", text: "Leave thread" },
  value: "leave",
};

/** The reply's buttons: Leave thread in a channel, Delete session once a project session is done. */
function replyActions(
  d: SessionDeletion | null | undefined,
  leave: boolean,
): SlackBlock | null {
  const elements = [
    ...(leave ? [LEAVE_BUTTON] : []),
    ...(d ? deleteActions(d).elements : []),
  ];

  return elements.length > 0 ? { type: "actions", elements } : null;
}

function deleteActions(d: SessionDeletion): {
  type: "actions";
  elements: Record<string, unknown>[];
} {
  return {
    type: "actions",
    elements: [
      {
        type: "button",
        action_id: ACTION_DELETE_SESSION,
        text: { type: "plain_text", text: "Delete session" },
        value: JSON.stringify({ s: d.sessionId }),
        confirm: {
          title: { type: "plain_text", text: "Delete this session?" },
          text: { type: "plain_text", text: deletionWarning(d) },
          confirm: { type: "plain_text", text: "Delete" },
          deny: { type: "plain_text", text: "Cancel" },
          style: "danger",
        },
      },
    ],
  };
}

/** Slack caps a section's text at 3000 characters. */
const SECTION_LIMIT = 3000;

function sections(text: string): SlackBlock[] {
  const out: SlackBlock[] = [];
  let rest = text;
  while (rest.length > 0) {
    let cut = rest.length;
    if (cut > SECTION_LIMIT) {
      const newline = rest.lastIndexOf("\n", SECTION_LIMIT);
      cut = newline > 0 ? newline : SECTION_LIMIT;
    }
    out.push({
      type: "section",
      text: { type: "mrkdwn", text: rest.slice(0, cut) },
    });
    rest = rest.slice(cut).replace(/^\n/, "");
  }

  return out;
}

/** The status message, for apps without `reactions:write`. */
export function statusMessage(opts: {
  activity: Activity;
  project: string;
  links: SessionLinks | null;
  /** A finished project session offers Delete session. */
  deletion?: SessionDeletion | null;
}): { text: string; blocks: SlackBlock[] } {
  const label = ACTIVITY_LABEL[opts.activity];
  const finished = FINAL_ACTIVITIES.includes(opts.activity);
  const headline = finished ? label : `Working on it: ${label.toLowerCase()}`;
  const blocks: SlackBlock[] = [
    { type: "section", text: { type: "mrkdwn", text: `*${headline}*` } },
    contextBlock(opts.project, opts.links),
  ];
  if (finished && opts.deletion) {
    blocks.push(deleteActions(opts.deletion));
  }

  return { text: headline, blocks };
}

/** The agent's answer, with its links and, once a project session is done, Delete session. */
export function replyMessage(opts: {
  body: string;
  project: string;
  links: SessionLinks | null;
  deletion?: SessionDeletion | null;
  /** A channel thread offers Leave thread, so replies there stop reaching Argus. */
  leave?: boolean;
}): { text: string; blocks: SlackBlock[] } {
  const blocks = [
    ...sections(opts.body),
    contextBlock(opts.project, opts.links),
  ];
  const actions = replyActions(opts.deletion, opts.leave ?? false);
  if (actions) {
    blocks.push(actions);
  }

  return { text: opts.body, blocks };
}

/** The clicked reply once Argus left: Leave thread gone, a line saying who and how to undo. */
export function leftThreadMessage(opts: {
  by: string;
  message?: { text: string; blocks: SlackBlock[] } | null;
}): { text: string; blocks: SlackBlock[] } {
  const line = `${escapeText(opts.by)} took Argus out of this thread. Mention Argus to bring it back.`;
  const blocks = (opts.message?.blocks ?? []).flatMap((b): SlackBlock[] => {
    if (b.type !== "actions") {
      return [b];
    }
    const elements = ((b.elements as { action_id?: string }[]) ?? []).filter(
      (e) => e.action_id !== ACTION_LEAVE_THREAD,
    );

    return elements.length > 0 ? [{ ...b, elements }] : [];
  });

  return {
    text: opts.message?.text || line,
    blocks: [
      ...blocks,
      { type: "context", elements: [{ type: "mrkdwn", text: line }] },
    ],
  };
}

/** The same message with new words: its links and buttons stay. */
export function withBody(
  message: { blocks: SlackBlock[] },
  body: string,
): { text: string; blocks: SlackBlock[] } {
  return {
    text: body,
    blocks: [
      ...sections(body),
      ...message.blocks.filter((b) => b.type !== "section"),
    ],
  };
}

/**
 * The message whose Delete session was pressed: its words stay, the links and
 * the button give way to who deleted it.
 */
export function sessionDeletedMessage(opts: {
  project: string;
  by: string;
  message?: { text: string; blocks: SlackBlock[] } | null;
}): { text: string; blocks: SlackBlock[] } {
  const line = `Session deleted by ${escapeText(opts.by)}`;
  const kept = (opts.message?.blocks ?? []).filter((b) => b.type === "section");
  const deleted: SlackBlock = {
    type: "context",
    elements: [
      { type: "mrkdwn", text: `*${escapeText(opts.project)}*  ·  ${line}` },
    ],
  };
  if (opts.message && kept.length > 0) {
    return { text: opts.message.text || line, blocks: [...kept, deleted] };
  }

  return {
    text: line,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `*${line}*` } },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `*${escapeText(opts.project)}*` }],
      },
    ],
  };
}

export function parseDeleteValue(value: string): string | null {
  try {
    const parsed = JSON.parse(value) as { s?: unknown };
    if (typeof parsed.s === "string") {
      return parsed.s;
    }
  } catch {
    // Not ours.
  }

  return null;
}

export function projectPicker(projects: string[]): {
  text: string;
  blocks: SlackBlock[];
} {
  const text = "Which project should I work in?";
  const sorted = [...projects].sort((a, b) =>
    projectName(a).localeCompare(projectName(b)),
  );
  const element =
    sorted.length <= 5
      ? sorted.map((root) => ({
          type: "button",
          action_id: `${ACTION_PICK_PROJECT}:${projectToken(root)}`,
          text: { type: "plain_text", text: projectName(root).slice(0, 75) },
          value: projectToken(root),
        }))
      : [
          {
            type: "static_select",
            action_id: ACTION_PICK_PROJECT,
            placeholder: { type: "plain_text", text: "Pick a project" },
            options: sorted.slice(0, 100).map((root) => ({
              text: {
                type: "plain_text",
                text: projectName(root).slice(0, 75),
              },
              value: projectToken(root),
            })),
          },
        ];

  return {
    text,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text } },
      { type: "actions", elements: element },
    ],
  };
}

export function pickedProject(repoRoot: string): {
  text: string;
  blocks: SlackBlock[];
} {
  const text = `Working in *${escapeText(projectName(repoRoot))}*.`;

  return {
    text,
    blocks: [{ type: "section", text: { type: "mrkdwn", text } }],
  };
}

/** What a tool call wants to do, in one short line or code block. */
export function describeToolInput(
  toolName: string,
  input: Record<string, unknown>,
): string {
  const str = (key: string): string | null =>
    typeof input[key] === "string" ? (input[key] as string) : null;
  const code = (value: string): string =>
    `\`\`\`${escapeText(value.length > 1200 ? `${value.slice(0, 1200)}…` : value)}\`\`\``;
  const command = str("command");
  if (command) {
    return code(command);
  }
  const file = str("file_path") ?? str("notebook_path") ?? str("path");
  if (file) {
    return `\`${escapeText(path.basename(file))}\``;
  }
  const url = str("url") ?? str("query");
  if (url) {
    return escapeText(url.slice(0, 300));
  }
  const plan = toolName === "ExitPlanMode" ? str("plan") : null;
  if (plan) {
    return escapeText(plan.slice(0, 1500));
  }

  return "";
}

export interface PermissionRef {
  agentId: string;
  toolUseId: string;
}

export function permissionPrompt(opts: {
  ref: PermissionRef;
  toolName: string;
  toolInput: Record<string, unknown>;
  /** False for prompts a yes/no can't answer (a question, a secret). */
  answerable: boolean;
  links: SessionLinks | null;
}): { text: string; blocks: SlackBlock[] } {
  const text = opts.answerable
    ? `The agent wants to use ${opts.toolName}.`
    : "The agent needs you in Argus.";
  const detail = describeToolInput(opts.toolName, opts.toolInput);
  const blocks: SlackBlock[] = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*${opts.answerable ? "Approval needed" : "The agent needs you"}*: \`${escapeText(opts.toolName)}\`${detail ? `\n${detail}` : ""}`,
      },
    },
  ];
  if (opts.answerable) {
    const value = JSON.stringify({
      a: opts.ref.agentId,
      t: opts.ref.toolUseId,
    });
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: ACTION_ALLOW,
          style: "primary",
          text: { type: "plain_text", text: "Approve" },
          value,
        },
        {
          type: "button",
          action_id: ACTION_DENY,
          style: "danger",
          text: { type: "plain_text", text: "Deny" },
          value,
        },
      ],
    });
  } else if (opts.links) {
    blocks.push({
      type: "context",
      elements: [
        { type: "mrkdwn", text: `Answer it in Argus. ${linkLine(opts.links)}` },
      ],
    });
  }

  return { text, blocks };
}

export function permissionAnswered(opts: {
  toolName: string;
  decision: "allow" | "deny";
  /**
   * Who answered in Slack, by name (null on a prompt only they see); null when
   * it was answered in Argus. A name, not a mention: mentions notify.
   */
  by: { name: string | null } | null;
}): { text: string; blocks: SlackBlock[] } {
  const verb = opts.decision === "allow" ? "Approved" : "Denied";
  let who = " in Argus";
  if (opts.by) {
    who = opts.by.name ? ` by ${escapeText(opts.by.name)}` : "";
  }
  const text = `${verb}${who}: \`${escapeText(opts.toolName)}\``;

  return {
    text,
    blocks: [{ type: "context", elements: [{ type: "mrkdwn", text }] }],
  };
}

/** A turn that stopped short: why, and a Resume button when it can resume. */
export function failureMessage(opts: {
  failure: Pick<TeammateThreadFailure, "reason" | "resets_at">;
  /** The teammate speaking, when it is one. */
  speaker: string | null;
  resumable: boolean;
  links: SessionLinks | null;
  /** A project session whose turn is over offers Delete session. */
  deletion?: SessionDeletion | null;
}): { text: string; blocks: SlackBlock[] } {
  const line = failureLine(opts.failure);
  const text = opts.speaker ? `*${escapeText(opts.speaker)}:* ${line}` : line;
  const blocks: SlackBlock[] = [
    { type: "section", text: { type: "mrkdwn", text } },
  ];
  if (opts.resumable) {
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: ACTION_RESUME,
          style: "primary",
          text: { type: "plain_text", text: "Resume" },
          value: JSON.stringify({ r: line.slice(0, 1500) }),
        },
      ],
    });
  }
  if (opts.links) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: linkLine(opts.links) }],
    });
  }
  if (opts.deletion) {
    blocks.push(deleteActions(opts.deletion));
  }

  return { text, blocks };
}

function failureLine(
  failure: Pick<TeammateThreadFailure, "reason" | "resets_at">,
): string {
  const reason = `Stopped: ${escapeText(failure.reason)}`;
  if (failure.resets_at === null) {
    return reason;
  }
  const seconds = Math.floor(failure.resets_at / 1000);
  const fallback = new Date(failure.resets_at).toISOString();

  return `${reason} It resets <!date^${seconds}^{date_short_pretty} at {time}|${fallback}>.`;
}

/** The failure message once someone pressed Resume on it. */
export function resumedMessage(opts: { line: string; by: string }): {
  text: string;
  blocks: SlackBlock[];
} {
  return {
    text: opts.line,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: opts.line } },
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `Resumed by ${escapeText(opts.by)}` },
        ],
      },
    ],
  };
}

export function parseResumeValue(value: string): string {
  try {
    const parsed = JSON.parse(value) as { r?: unknown };
    if (typeof parsed.r === "string") {
      return parsed.r;
    }
  } catch {
    // Not ours.
  }

  return "Stopped.";
}

export function parsePermissionValue(value: string): PermissionRef | null {
  try {
    const parsed = JSON.parse(value) as { a?: unknown; t?: unknown };
    if (typeof parsed.a === "string" && typeof parsed.t === "string") {
      return { agentId: parsed.a, toolUseId: parsed.t };
    }
  } catch {
    // Not ours.
  }

  return null;
}
