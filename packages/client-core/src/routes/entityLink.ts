/**
 * `argus://` links in chat, which clients draw as pills: the kind of thing a
 * route points at, as `EntityLink` in ArgusCore and Android's `:core` read it.
 */

export type EntityLinkKind =
  | "agent"
  | "assistant"
  | "automation"
  | "blueprint"
  | "branch"
  /** A GitHub Actions run: a live card, opened in a session's Actions route. */
  | "ciRun"
  | "commit"
  | "device"
  /** A GitHub or GitLab issue, which Argus has no screen for: opens in the browser. */
  | "externalIssue"
  | "inbox"
  | "issue"
  | "proposal"
  | "pullRequest"
  | "run"
  | "screen"
  | "session"
  | "settings"
  | "teammate"
  | "usage";

export interface EntityLink {
  /** The routing doc's path, query included. */
  path: string;
  kind: EntityLinkKind;
}

const SCREENS = new Set([
  "",
  "compare",
  "design",
  "notifications",
  "projects",
  "runtimes",
  "skills",
]);

function kindOf(parts: string[]): EntityLinkKind | null {
  const [head, second, third, fourth] = parts;
  switch (head) {
    case "sessions":
      if (second === "archived") {
        return "screen";
      }

      return second && third === "agents" && fourth ? "agent" : "session";
    case "automations":
      if (second === "quick") {
        return third === "runs" && fourth ? "run" : "screen";
      }

      return third === "runs" && fourth ? "run" : "automation";
    case "agents":
      return "agent";
    case "teammates":
      return "teammate";
    case "assistant":
      return "assistant";
    case "pull-requests":
      return "pullRequest";
    case "issues":
      return "issue";
    case "inbox":
      return second === "proposals" && third ? "proposal" : "inbox";
    case "blueprints":
      return "blueprint";
    case "devices":
      return "device";
    case "usage":
      return "usage";
    case "settings":
      return "settings";
    case "actions":
      return parts.length === 5 &&
        parts[3] === "runs" &&
        /^\d+$/.test(parts[4]!)
        ? "ciRun"
        : null;
    default:
      return SCREENS.has(head ?? "") ? "screen" : null;
  }
}

/** Null for anything but an `argus://` link to a known route. */
export function parseEntityLink(url: string): EntityLink | null {
  const match = /^argus:\/\/(.*)$/i.exec(url.trim());
  if (!match) {
    return null;
  }
  const path = `/${match[1].replace(/^\/+/, "")}`;
  const parts = path
    .split(/[?#]/, 1)[0]
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  if (parts.join("/") === "external/issue") {
    return externalUrlOf(path) ? { path, kind: "externalIssue" } : null;
  }
  const kind = gitKind(parts, path) ?? kindOf(parts);

  return kind ? { path, kind } : null;
}

/** `/sessions/:s/git/history?commit=`, `/sessions/:s/git/branches/:b` and `/sessions/:s/git/actions?run=`. */
function gitKind(parts: string[], path: string): EntityLinkKind | null {
  if (parts[0] !== "sessions" || parts[2] !== "git") {
    return null;
  }
  if (parts[3] === "branches" && parts[4]) {
    return "branch";
  }
  const query = new URLSearchParams(path.split("?")[1]?.split("#")[0] ?? "");

  if (
    parts[3] === "actions" &&
    parts.length === 4 &&
    /^\d+$/.test(query.get("run") ?? "")
  ) {
    return "ciRun";
  }

  return parts[3] === "history" && query.get("commit") ? "commit" : null;
}

/** Kinds that get a live card under the message, not just a pill. */
export const REFERENCE_CARD_KINDS = [
  "agent",
  "session",
  "proposal",
  "pullRequest",
  "issue",
  "run",
  "ciRun",
] as const satisfies readonly EntityLinkKind[];

export type ReferenceCardKind = (typeof REFERENCE_CARD_KINDS)[number];

/** What a card looks its entity up by. */
export type EntityReference =
  | {
      kind: "ciRun";
      path: string;
      /** `owner/repo`; null for the session route, whose session names it. */
      repo: string | null;
      sessionId: string | null;
      runId: number;
    }
  | {
      kind: "pullRequest";
      path: string;
      /** `owner/repo`, or a GitLab project's group path. */
      repo: string;
      number: number;
    }
  | { kind: "agent"; path: string; sessionId: string; agentId: string }
  | { kind: "issue"; path: string; identifier: string }
  | { kind: "proposal"; path: string; proposalId: string }
  | { kind: "run"; path: string; automationId: string; runId: string }
  | { kind: "session"; path: string; sessionId: string };

/** Most cards drawn under one message; the rest are counted. */
export const MAX_REFERENCE_CARDS = 6;

function segments(path: string): string[] {
  return path
    .split(/[?#]/, 1)[0]
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
}

/** The ids a card-kind link names; null for any other link. */
export function entityReference(link: EntityLink): EntityReference | null {
  const parts = segments(link.path);
  const { path } = link;
  switch (link.kind) {
    case "agent":
      return parts[0] === "sessions" && parts[1] && parts[3]
        ? { kind: "agent", path, sessionId: parts[1], agentId: parts[3] }
        : null;
    case "session":
      return parts[0] === "sessions" && parts[1]
        ? { kind: "session", path, sessionId: parts[1] }
        : null;
    case "proposal":
      return parts[2] ? { kind: "proposal", path, proposalId: parts[2] } : null;
    case "pullRequest": {
      const rest = parts.slice(1);
      const guide = rest.at(-1) === "guide" ? 1 : 0;
      const number = Number(rest[rest.length - 1 - guide]);
      const repo = rest.slice(0, rest.length - 1 - guide);

      return Number.isInteger(number) && number > 0 && repo.length >= 2
        ? { kind: "pullRequest", path, repo: repo.join("/"), number }
        : null;
    }
    case "issue": {
      const identifier = parts.at(-1) ?? "";

      return /^[A-Za-z][A-Za-z0-9]*-\d+$/.test(identifier)
        ? { kind: "issue", path, identifier: identifier.toUpperCase() }
        : null;
    }
    case "ciRun":
      if (parts[0] === "actions") {
        return {
          kind: "ciRun",
          path,
          repo: `${parts[1]}/${parts[2]}`,
          sessionId: null,
          runId: Number(parts[4]),
        };
      }

      return {
        kind: "ciRun",
        path,
        repo: null,
        sessionId: parts[1] ?? null,
        runId: Number(queryOf(path).get("run")),
      };
    case "run":
      return parts[1] && parts[3]
        ? { kind: "run", path, automationId: parts[1], runId: parts[3] }
        : null;
    default:
      return null;
  }
}

/** A reference's identity: two links to the same thing make one card. */
export function referenceKey(ref: EntityReference): string {
  switch (ref.kind) {
    case "agent":
      return `agent:${ref.agentId}`;
    case "session":
      return `session:${ref.sessionId}`;
    case "proposal":
      return `proposal:${ref.proposalId}`;
    case "pullRequest":
      return `pullRequest:${ref.repo.toLowerCase()}#${ref.number}`;
    case "issue":
      return `issue:${ref.identifier}`;
    case "run":
      return `run:${ref.runId}`;
    case "ciRun":
      return `ciRun:${ref.runId}`;
  }
}

const CODE = /(^|\n)(```|~~~)[\s\S]*?(?:\n\2[^\n]*(?=\n|$)|$)|(`+)[^`]*?\3/g;
const LINK = /(?<!!)\[[^\]\n]*\]\((argus:\/\/[^)\s]+)\)/gi;

/**
 * The card-kind `argus://` links in a message, each once, in the order they
 * first appear. Links inside code don't count; `exclude` drops the one whose
 * screen this message is already on.
 */
export function extractEntityLinks(
  markdown: string,
  exclude?: (ref: EntityReference) => boolean,
): EntityReference[] {
  const text = markdown.replace(CODE, (match, lead: string | undefined) =>
    (lead ?? "").padEnd(match.length, " "),
  );
  const seen = new Set<string>();
  const out: EntityReference[] = [];
  for (const match of text.matchAll(LINK)) {
    const link = parseEntityLink(match[1]);
    const ref = link ? entityReference(link) : null;
    if (!ref || exclude?.(ref)) {
      continue;
    }
    const key = referenceKey(ref);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(ref);
    }
  }

  return out;
}

export type PullRequestPillState = "closed" | "draft" | "merged" | "open";

/** A pull request pill's `?state=`, for its state icon; null for any other link. */
export function pullRequestPillState(
  link: EntityLink,
): PullRequestPillState | null {
  if (link.kind !== "pullRequest") {
    return null;
  }
  const state = new URLSearchParams(
    link.path.split("?")[1]?.split("#")[0] ?? "",
  ).get("state");

  return state === "open" ||
    state === "draft" ||
    state === "merged" ||
    state === "closed"
    ? state
    : null;
}

function queryOf(path: string): URLSearchParams {
  return new URLSearchParams(path.split("?")[1]?.split("#")[0] ?? "");
}

function externalUrlOf(path: string): string | null {
  const raw = queryOf(path).get("url");
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);

    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Where an external issue pill opens: its http(s) `?url=`; null for in-app links. */
export function externalIssueUrl(link: EntityLink): string | null {
  return link.kind === "externalIssue" ? externalUrlOf(link.path) : null;
}

/** An external issue pill's `?state=`, for its icon; null for any other link. */
export function externalIssueState(link: EntityLink): "closed" | "open" | null {
  if (link.kind !== "externalIssue") {
    return null;
  }
  const state = queryOf(link.path).get("state");

  return state === "open" || state === "closed" ? state : null;
}

/** A shell command that waits on CI, as an agent runs it: what its card shows. */
export type WatchedCi =
  | { kind: "checks"; repo: string | null; number: number | null }
  | { kind: "run"; repo: string | null; runId: number };

/**
 * `gh run watch <id>` or `gh pr checks [<n>] --watch`, with `-R owner/repo` or the
 * session's repository; null for any other command or a `gh run watch` with no id.
 */
export function watchedCi(command: string): WatchedCi | null {
  const first = command.trim().split(/\s*(?:&&|\|\||;|\|)\s*/)[0] ?? "";
  const words =
    first
      .match(/"[^"]*"|'[^']*'|\S+/g)
      ?.map((w) => w.replace(/^["']|["']$/g, "")) ?? [];
  if (words[0] !== "gh") {
    return null;
  }
  let repo: string | null = null;
  let watch = false;
  const rest: string[] = [];
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!;
    if (w === "-R" || w === "--repo") {
      repo = words[++i] ?? null;
    } else if (w.startsWith("--repo=")) {
      repo = w.slice(7);
    } else if (w === "--watch") {
      watch = true;
    } else if (w.startsWith("-")) {
      // `--interval 10`, `-i 10`: skip the flag's value too.
      if (
        (w === "--interval" || w === "-i") &&
        /^\d+$/.test(words[i + 1] ?? "")
      ) {
        i++;
      }
    } else {
      rest.push(w);
    }
  }
  if (repo !== null && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return null;
  }
  const [group, verb, target] = rest;
  if (group === "run" && verb === "watch" && /^\d+$/.test(target ?? "")) {
    return { kind: "run", repo, runId: Number(target) };
  }
  if (group === "pr" && verb === "checks" && watch) {
    if (target !== undefined && !/^\d+$/.test(target)) {
      return null;
    }
    const number = target === undefined ? null : Number(target);

    return { kind: "checks", repo, number };
  }

  return null;
}
