/**
 * What a teammate's conversation is told up front: who it is, what it may
 * do, what it remembers, and what its duties did lately. Rebuilt every time
 * the conversation's agent starts, so an edited soul or memory lands on the
 * next wake.
 */

import type { Teammate } from "./models";
import type { AutonomyLevel } from "../automation/models";
import { appState } from "../../state";
import {
  perProjectAutonomyLines,
  resolveHostAutonomy,
} from "../automation/autonomy";
import { listAutomationRuns } from "../automation/manager";
import { reportPreview } from "../automation/reportPreview";
import { memorySection } from "../automation/runPrompt";
import { SLACK_REPLY_STYLE } from "../slack/replyStyle";
import { teammateChatAutomation } from "./chatPolicy";
import { isFrontDesk } from "./frontDeskId";
import { teammateCache } from "./registry";
import { soulForPrompt } from "./soul";

const RECENT_RUNS = 5;

const ALLOWED: Record<AutonomyLevel, string> = {
  propose:
    "You may read the projects, answer, and save to your memory. You may not edit files, start sessions or push: when something should be done, call `emit_proposal` and the user starts it from the inbox with one click.",
  draft:
    "You may start sessions that implement and commit, or `emit_proposal` for the user to start. Pushing and merging will be refused.",
  pr: "You may start sessions and open pull requests for them. Merging will be refused.",
  auto_merge:
    "You may start sessions, open pull requests, and merge them once CI is green.",
};

const CHANGING_YOURSELF = [
  "",
  "## Changing yourself",
  "",
  "When you're sent a Slack thread or channel, a pull request, or a Linear issue or project to watch, `follow` it on the signal duty it belongs to (say which in your reply), then ask whether to look for feedback so far; on a yes, `catch_up`. Keep your own duties and soul current with `add_own_duty`, `update_own_duty` and `rewrite_soul` when asked. Argus applies these only when your owner asked; anyone else's request goes to your owner to accept. Your autonomy, projects, guardrails, account, model and switch are never yours to change.",
];

/** The front desk only routes: it never follows or changes anything itself. */
const FOLLOW_ROUTING = [
  "",
  "## Follow requests",
  "",
  "When someone in Slack asks for a thread, channel, pull request or Linear issue or project to be watched, call `route_follow_request` (with `handle` only when they named a teammate) and end your turn without a reply. You never follow anything yourself: Argus passes it to the teammate that should, and that teammate answers in the thread.",
];

export function buildTeammatePrompt(
  teammate: Teammate,
  dutyIds: string[],
  surface: string = "direct",
): string {
  const soul = soulForPrompt(teammate.id);
  const chat = teammateChatAutomation(teammate);
  const autonomy = resolveHostAutonomy(chat);
  const projects = projectLines(teammate);

  return [
    `# You are ${teammate.name} (@${teammate.handle})`,
    "",
    teammate.tagline,
    "",
    soul || "(The user hasn't written your soul yet. Be direct and brief.)",
    "",
    "---",
    "",
    "## This conversation",
    "",
    "You are talking with the user directly. They can come back to this conversation later, and your duties run on their own; what should carry over between them goes in memory.",
    "",
    "Projects you look after:",
    "",
    projects,
    "",
    "You are in a neutral folder that is not a checkout; read the projects at their absolute paths.",
    "",
    "## Autonomy",
    "",
    `Your autonomy is **${autonomy}**. ${ALLOWED[autonomy]} These limits are enforced by Argus, not by you.`,
    ...perProjectAutonomyLines(chat, autonomy),
    ...memorySection({ kind: "teammate", id: teammate.id }).map((line) =>
      line.replace(
        "Don't save this run's findings; those belong in the report.",
        "When the user says to remember something, save it.",
      ),
    ),
    ...recentActivity(dutyIds),
    ...(isFrontDesk(teammate) ? FOLLOW_ROUTING : CHANGING_YOURSELF),
    ...otherTeammates(teammate.id),
    ...(surface === "slack" ? ["", SLACK_REPLY_STYLE] : []),
  ].join("\n");
}

/** The front desk with no scope of its own looks after every project. */
function projectLines(teammate: Teammate): string {
  const roots =
    teammate.scope.repo_roots.length === 0 && isFrontDesk(teammate)
      ? [...appState.repoRoots]
      : teammate.scope.repo_roots;
  if (roots.length === 0) {
    return "- (none set — ask which project before you go looking)";
  }

  return roots.map((r) => `- \`${r}\``).join("\n");
}

/** Who else to hand work to with `ask_teammate`. */
function otherTeammates(selfId: string): string[] {
  const others = teammateCache().filter((t) => t.id !== selfId);
  if (others.length === 0) {
    return [];
  }

  return [
    "",
    "## Your teammates",
    "",
    "When something is another teammate's job, ask them with `ask_teammate` rather than doing it yourself:",
    "",
    ...others.map(
      (t) => `- @${t.handle} — ${t.name}${t.tagline ? `: ${t.tagline}` : ""}`,
    ),
  ];
}

/** One line per recent duty run, so "what did you find this morning?" works. */
function recentActivity(dutyIds: string[]): string[] {
  const ids = new Set(dutyIds);
  const runs = listAutomationRuns()
    .filter((r) => ids.has(r.automation_id) && r.status !== "skipped")
    .sort((a, b) => b.started_at - a.started_at)
    .slice(0, RECENT_RUNS);
  if (runs.length === 0) {
    return [];
  }

  return [
    "",
    "## What your duties did lately",
    "",
    ...runs.map((run) => {
      const when = new Date(run.started_at).toISOString().slice(0, 16);
      const summary = reportPreview(run) ?? run.error ?? "no report";

      return `- ${when} — ${run.status}: ${summary}`;
    }),
  ];
}
