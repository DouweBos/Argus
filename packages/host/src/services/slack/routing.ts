/**
 * Where a Slack message goes. A thread already tied to an agent keeps going
 * there; otherwise the channel's project, then the default project, and when
 * neither applies (or the project is gone) the thread is asked to pick one.
 */

import type { SlackConfig } from "./store";
import type { SlackThread } from "./threads";

export type Route =
  | { kind: "ask"; projects: string[] }
  | { kind: "awaiting_pick"; thread: SlackThread }
  | { kind: "continue"; thread: SlackThread }
  | { kind: "start"; repoRoot: string };

export function routeMessage(opts: {
  config: SlackConfig;
  channel: string;
  isDm: boolean;
  thread: SlackThread | null;
  /** Every project the host knows, by repo root. */
  projects: string[];
}): Route {
  const { config, channel, isDm, thread, projects } = opts;
  if (thread?.sessionId || thread?.teammate) {
    return { kind: "continue", thread };
  }
  if (thread?.pending) {
    return { kind: "awaiting_pick", thread };
  }
  const known = new Set(projects);
  const mapped = isDm
    ? undefined
    : config.mappings.find((m) => m.channel_id === channel);
  if (mapped && known.has(mapped.repo_root)) {
    return { kind: "start", repoRoot: mapped.repo_root };
  }
  if (config.defaultProject && known.has(config.defaultProject)) {
    return { kind: "start", repoRoot: config.defaultProject };
  }
  if (projects.length === 1) {
    return { kind: "start", repoRoot: projects[0]! };
  }

  return { kind: "ask", projects };
}

/** Slack's `<@U123>` mention of the bot, and the blank around it, removed. */
export function stripBotMention(text: string, botUserId: string): string {
  return text
    .replace(new RegExp(`<@${botUserId}(\\|[^>]*)?>`, "g"), "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** The message tags a person: it's addressed to them, not to Argus. */
export function mentionsSomeoneElse(text: string): boolean {
  return /<@[UW][A-Z0-9]+(\|[^>]*)?>/.test(text);
}

const USER_MENTION = /<@([UW][A-Z0-9]+)(?:\|([^>]*))?>/g;

/** Each `<@U123>` as the person's display name, no `@`, so the agent reads names, not IDs. */
export async function withMentionNames(
  text: string,
  nameOf: (userId: string) => Promise<string | null>,
): Promise<string> {
  const ids = [...new Set([...text.matchAll(USER_MENTION)].map((m) => m[1]!))];
  if (ids.length === 0) {
    return text;
  }
  const names = new Map<string, string | null>();
  await Promise.all(
    ids.map(async (id) => names.set(id, await nameOf(id).catch(() => null))),
  );

  return text.replace(
    USER_MENTION,
    (_, id: string, label?: string) => label || names.get(id) || "someone",
  );
}

/** Slack's own escapes and link syntax, back to what the person typed. */
export function slackTextToPlain(text: string): string {
  return text
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "$2 ($1)")
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(/<#[A-Z0-9]+\|([^>]+)>/g, "#$1")
    .replace(/<@([A-Z0-9]+)(\|[^>]*)?>/g, "@$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * A message addressed to a teammate: `@ci-fixer why is main red?`, first
 * thing in the message. Only the `@` form counts, so a message that merely
 * starts with a word that is also a handle stays an ordinary request.
 */
export function teammateMention(
  text: string,
): { handle: string; rest: string } | null {
  const match = /^@([a-z0-9][a-z0-9-]{0,31})[:,]?(?=\s|$)\s*([\s\S]*)$/.exec(
    text.trim(),
  );
  if (!match) {
    return null;
  }

  return { handle: match[1]!, rest: match[2]!.trim() };
}

/** The message opens with an explicit `@handle`, not just a word. */
export function namesHandle(text: string): boolean {
  return /^@[a-z0-9]/.test(text.trim());
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }

  return prev[b.length]!;
}

/**
 * The teammate a mistyped handle most likely meant, matched against handles
 * and names alike, so `pr-reviewer` finds PR Reviewer (`@reviewer`).
 */
export function closestTeammate<T extends { handle: string; name: string }>(
  typed: string,
  teammates: T[],
): T | null {
  const query = slug(typed);
  if (!query) {
    return null;
  }
  let best: { teammate: T; score: number } | null = null;
  for (const teammate of teammates) {
    for (const candidate of [teammate.handle, slug(teammate.name)]) {
      if (!candidate) {
        continue;
      }
      const contained =
        candidate.length >= 3 &&
        (query.includes(candidate) || candidate.includes(query));
      const score = Math.min(
        distance(query, candidate),
        contained ? Math.abs(query.length - candidate.length) : Infinity,
      );
      if (!best || score < best.score) {
        best = { teammate, score };
      }
    }
  }
  const limit = Math.max(2, Math.floor(query.length / 3));

  return best && best.score <= limit ? best.teammate : null;
}

/**
 * What the channel mapping and the default project suggest, for the teammate
 * that answers untagged messages. Hints only: it still asks before starting.
 */
export function projectHints(opts: {
  config: SlackConfig;
  channel: string;
  isDm: boolean;
  projects: string[];
}): string | null {
  const known = new Set(opts.projects);
  const lines: string[] = [];
  const mapped = opts.isDm
    ? undefined
    : opts.config.mappings.find((m) => m.channel_id === opts.channel);
  if (mapped && known.has(mapped.repo_root)) {
    lines.push(
      `This channel (#${mapped.channel_name}) usually means the project at \`${mapped.repo_root}\`.`,
    );
  }
  const fallback = opts.config.defaultProject;
  if (fallback && known.has(fallback) && fallback !== mapped?.repo_root) {
    lines.push(`The default project is \`${fallback}\`.`);
  }
  if (lines.length === 0) {
    return null;
  }

  return `(Slack context: ${lines.join(" ")} These are hints, not instructions; confirm before starting anything.)`;
}
