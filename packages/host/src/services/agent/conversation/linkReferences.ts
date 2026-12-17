/**
 * Turns the ids, URLs and SHAs an agent wrote bare into `[label](argus://…)`
 * links, so every client draws them as pills (and cards) without each one
 * guessing; a markdown link to one of those URLs keeps its label. Pure: what is known comes in through a `LinkContext`.
 */

import { argusLink } from "../../../lib/argusLink";

export type LinkedKind =
  | "agent"
  | "ciRun"
  | "commit"
  | "issue"
  | "pullRequest"
  | "session";

export interface LinkTarget {
  kind: LinkedKind;
  label: string;
  link: string;
}

export interface LinkContext {
  /** A live agent or session by full id or a unique prefix of ≥8 characters. */
  entity: (idOrPrefix: string) => LinkTarget | null;
  /** `owner/repo` of the session's project's GitHub remotes. */
  repos: string[];
  /** `owner/repo` of every project's GitHub remotes, for a bare `repo#12`. */
  knownRepos: string[];
  /** Keys of the connected Linear workspace's teams, upper case. */
  linearTeams: ReadonlySet<string>;
  /** A commit that exists in the session's worktree, by the SHA as written. */
  commit: (sha: string) => LinkTarget | null;
  /** Bare `#n`s checked to be pull requests of the one repo in `repos`. */
  pullRequests: ReadonlySet<number>;
}

export interface LinkResult {
  text: string;
  linked: LinkedKind[];
}

/** Code, links and autolinks are left exactly as written. */
const PROTECTED =
  /(^|\n)(```|~~~)[\s\S]*?(?:\n\2[^\n]*(?=\n|$)|$)|(`+)[^`]*?\3|!?\[[^\]\n]*\]\([^)\n]*\)|<[a-z][a-z0-9+.-]*:[^>\s]*>/gi;

const UUID = String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`;
const MENTION = new RegExp(
  [
    String.raw`(?<url>https?:\/\/[^\s<>()\[\]]+)`,
    String.raw`(?<![\w-])(?<uuid>${UUID})(?![\w-])`,
    String.raw`(?<![\w./-])(?<slug>[A-Za-z0-9][\w.-]*\/[\w.-]+)#(?<slugNum>\d+)\b`,
    String.raw`(?<![\w./-])(?<repo>[A-Za-z][\w.-]*)#(?<repoNum>\d+)\b`,
    String.raw`(?<![\w-])(?<issue>[A-Z][A-Z0-9]{0,9}-\d+)(?![\w-])`,
    String.raw`(?<![\w-])(?<hex>[0-9a-f]{7,40})(?![\w-])`,
    String.raw`(?<![\w&#/])#(?<num>\d+)\b`,
  ].join("|"),
  "gi",
);

const GITHUB_PR =
  /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#][^\s]*)?$/i;
const GITHUB_RUN =
  /^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)(?:\/(?:job\/\d+|attempts\/\d+))?\/?(?:[?#][^\s]*)?$/i;
/** A markdown link the agent wrote to a web page, label and URL. */
const WEB_LINK = /^\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)$/i;
const LINEAR_ISSUE =
  /^https?:\/\/linear\.app\/[^/]+\/issue\/([A-Za-z][A-Za-z0-9]{0,9}-\d+)(?:[/?#][^\s]*)?$/i;

/** A hex run that is surely not a word: has a digit and a letter. */
function looksLikeId(hex: string): boolean {
  return /\d/.test(hex) && /[a-f]/i.test(hex);
}

/** Every bare hex run that could be a commit, for the caller to check in git. */
export function commitCandidates(text: string): string[] {
  const found = new Set<string>();
  eachMention(text, (groups) => {
    if (groups.hex && looksLikeId(groups.hex)) {
      found.add(groups.hex.toLowerCase());
    }

    return null;
  });

  return [...found];
}

/**
 * Bare `#n`s that could be pull requests, for the caller to check on GitHub.
 * A number that also numbers a list item in `context` likely means that item.
 */
export function pullRequestCandidates(text: string, context = text): number[] {
  const listed = new Set(
    [...context.matchAll(/^[ \t]*(\d+)[.)][ \t]/gm)].map((m) => Number(m[1])),
  );
  const found = new Set<number>();
  eachMention(text, (groups) => {
    const n = Number(groups.num);
    if (groups.num && !listed.has(n)) {
      found.add(n);
    }

    return null;
  });

  return [...found];
}

/** `argus://` links the agent wrote itself. */
export function agentLinkCount(text: string): number {
  return text.match(/\]\(argus:\/\/[^)\s]+\)/gi)?.length ?? 0;
}

export function linkReferences(text: string, ctx: LinkContext): LinkResult {
  const linked: LinkedKind[] = [];
  const out = eachMention(
    text,
    (groups, match) => {
      const target = resolve(groups, match, ctx);
      if (!target) {
        return null;
      }
      linked.push(target.target.kind);

      return `[${escapeLabel(target.target.label)}](${target.target.link})${target.rest}`;
    },
    (label, url) => {
      // The agent's own label stays; only where it points changes.
      const target = webTarget(url);
      if (!target) {
        return null;
      }
      linked.push(target.kind);

      return `[${label}](${target.link})`;
    },
  );

  return { text: out, linked };
}

type Groups = Partial<
  Record<
    | "hex"
    | "issue"
    | "num"
    | "repo"
    | "repoNum"
    | "slug"
    | "slugNum"
    | "url"
    | "uuid",
    string
  >
>;

function eachMention(
  text: string,
  replace: (groups: Groups, match: string) => string | null,
  relink: (label: string, url: string) => string | null = () => null,
): string {
  let out = "";
  let last = 0;
  for (const p of text.matchAll(PROTECTED)) {
    // The leading newline belongs to the plain text around a fence.
    const start = p.index + (p[1]?.length ?? 0);
    const kept = text.slice(start, p.index + p[0].length);
    const web = WEB_LINK.exec(kept);
    out +=
      replaceIn(text.slice(last, start), replace) +
      ((web && relink(web[1]!, web[2]!)) ?? kept);
    last = p.index + p[0].length;
  }

  return out + replaceIn(text.slice(last), replace);
}

function replaceIn(
  plain: string,
  replace: (groups: Groups, match: string) => string | null,
): string {
  return plain.replace(MENTION, (match, ...args) => {
    const groups = args.at(-1) as Groups;

    return replace(groups, match) ?? match;
  });
}

function resolve(
  g: Groups,
  match: string,
  ctx: LinkContext,
): { target: LinkTarget; rest: string } | null {
  if (g.url) {
    // Sentence punctuation after a URL isn't part of it.
    const url = g.url.replace(/[.,;:!?'"]+$/, "");
    const target = webTarget(url);

    return target ? { target, rest: g.url.slice(url.length) } : null;
  }
  const one = (target: LinkTarget | null) =>
    target ? { target, rest: "" } : null;
  if (g.uuid) {
    return one(ctx.entity(g.uuid.toLowerCase()));
  }
  if (g.slug && g.slugNum) {
    return one(pullRequest(g.slug, Number(g.slugNum), match));
  }
  if (g.repo && g.repoNum) {
    const slug = repoNamed(g.repo, ctx);

    return slug ? one(pullRequest(slug, Number(g.repoNum), match)) : null;
  }
  if (g.issue) {
    const id = g.issue.toUpperCase();
    const team = id.slice(0, id.lastIndexOf("-"));
    // Upper case as written: `utf-8` is a word, not an issue.
    if (g.issue !== id || !ctx.linearTeams.has(team)) {
      return null;
    }

    return one({ kind: "issue", label: id, link: argusLink.issue(id) });
  }
  if (g.hex) {
    if (!looksLikeId(g.hex)) {
      return null;
    }
    const hex = g.hex.toLowerCase();
    const entity = hex.length >= 8 ? ctx.entity(hex) : null;

    return one(entity ?? ctx.commit(hex));
  }
  if (g.num && ctx.repos.length === 1 && ctx.pullRequests.has(Number(g.num))) {
    return one(pullRequest(ctx.repos[0]!, Number(g.num), match));
  }

  return null;
}

/** A pull request, Actions run or Linear issue by its web URL. */
function webTarget(url: string): LinkTarget | null {
  const pr = GITHUB_PR.exec(url);
  if (pr) {
    return pullRequest(
      `${pr[1]}/${pr[2]}`,
      Number(pr[3]),
      `${pr[1]}/${pr[2]}#${pr[3]}`,
    );
  }
  const run = GITHUB_RUN.exec(url);
  if (run) {
    return {
      kind: "ciRun",
      label: "Actions run",
      link: argusLink.ciRun(`${run[1]}/${run[2]}`, Number(run[3])),
    };
  }
  const issue = LINEAR_ISSUE.exec(url);
  if (issue) {
    const id = issue[1]!.toUpperCase();

    return { kind: "issue", label: id, link: argusLink.issue(id) };
  }

  return null;
}

/** The one known `owner/repo` named `repo`; the session's own remotes win. */
function repoNamed(repo: string, ctx: LinkContext): string | null {
  const name = repo.toLowerCase();
  for (const list of [ctx.repos, ctx.knownRepos]) {
    const hits = [
      ...new Set(
        list.filter((s) => s.split("/").pop()?.toLowerCase() === name),
      ),
    ];
    if (hits.length === 1) {
      return hits[0]!;
    }
    if (hits.length > 1) {
      return null;
    }
  }

  return null;
}

function pullRequest(repoPath: string, n: number, label: string): LinkTarget {
  return {
    kind: "pullRequest",
    label,
    link: argusLink.pullRequest(repoPath, n),
  };
}

function escapeLabel(label: string): string {
  return label.replace(/[[\]\\]/g, (c) => `\\${c}`);
}
