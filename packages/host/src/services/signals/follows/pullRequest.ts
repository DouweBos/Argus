/**
 * A followed pull request: what it is called, the words people use for the
 * feature it ships (searched for in Slack), and the Linear issues it names.
 */

import { tmpdir } from "node:os";
import { runClaudePrint } from "../../llm/oneShot";
import { gh } from "../sources/github";
import { linearKeysIn } from "./links";

export interface PullRequestFacts {
  title: string;
  body: string;
  branch: string;
  url: string;
  files: string[];
  state: string;
  /** Epoch ms; null while it isn't merged. */
  mergedAt: number | null;
}

export async function pullRequestFacts(
  repo: string,
  number: number,
): Promise<PullRequestFacts | null> {
  const out = await gh([
    "pr",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "title,body,headRefName,url,files,state,mergedAt",
  ]);
  if (!out) {
    return null;
  }
  try {
    const raw = JSON.parse(out) as {
      title?: string;
      body?: string;
      headRefName?: string;
      url?: string;
      state?: string;
      mergedAt?: string | null;
      files?: { path?: string }[];
    };

    return {
      title: raw.title ?? `#${number}`,
      body: raw.body ?? "",
      branch: raw.headRefName ?? "",
      url: raw.url ?? `https://github.com/${repo}/pull/${number}`,
      state: raw.state ?? "OPEN",
      mergedAt: raw.mergedAt ? Date.parse(raw.mergedAt) || null : null,
      files: (raw.files ?? []).flatMap((f) => (f.path ? [f.path] : [])),
    };
  } catch {
    return null;
  }
}

export function linkedLinearKeys(facts: PullRequestFacts): string[] {
  return linearKeysIn(facts.title, facts.branch.toUpperCase(), facts.body);
}

const MAX_TERMS = 8;
const STOP = new Set([
  "src",
  "lib",
  "app",
  "test",
  "tests",
  "index",
  "main",
  "utils",
  "components",
  "packages",
]);

/** `feat(checkout): add Apple Pay [ENG-12]` → `add Apple Pay`. */
function cleanTitle(title: string): string {
  return title
    .replace(/^\w+(\([^)]*\))?!?:\s*/, "")
    .replace(/\[?\b[A-Z][A-Z0-9]{1,9}-\d+\b\]?/g, "")
    .trim();
}

/** Without a model: the title, the conventional-commit scope and the changed areas' names. */
export function heuristicFeatureTerms(
  facts: PullRequestFacts,
  issueTitles: string[] = [],
): string[] {
  const terms: string[] = [];
  const add = (term: string) => {
    const t = term.trim();
    if (
      t.length >= 3 &&
      !terms.some((x) => x.toLowerCase() === t.toLowerCase())
    ) {
      terms.push(t);
    }
  };
  add(cleanTitle(facts.title));
  const scope = /^\w+\(([^)]+)\)/.exec(facts.title)?.[1];
  if (scope) {
    add(scope);
  }
  for (const title of issueTitles) {
    add(cleanTitle(title));
  }
  for (const path of facts.files) {
    const dirs = path
      .split("/")
      .slice(0, -1)
      .filter((d) => !STOP.has(d.toLowerCase()));
    const area = dirs.at(-1);
    if (area && /^[A-Za-z][\w-]+$/.test(area)) {
      add(area.replace(/[-_]/g, " "));
    }
  }

  return terms.slice(0, MAX_TERMS);
}

/** What people would call this feature in a Slack message, from a small model; the heuristic when that fails. */
export async function deriveFeatureTerms(
  facts: PullRequestFacts,
  issueTitles: string[] = [],
): Promise<string[]> {
  const prompt = [
    "A pull request is about to ship. List the words and short phrases people would use in a Slack message when they give feedback on what it changes: the feature's user-facing names, screen names and the areas it touches. No ticket keys, no file paths, no generic words like 'bug' or 'app'.",
    `Reply with ONLY a JSON array of at most ${MAX_TERMS} strings.`,
    "",
    `Title: ${facts.title}`,
    `Branch: ${facts.branch}`,
    ...(issueTitles.length > 0
      ? [`Linked issues: ${issueTitles.join("; ")}`]
      : []),
    `Changed files: ${facts.files.slice(0, 40).join(", ")}`,
    "",
    facts.body.slice(0, 3000),
  ].join("\n");
  const reply = await runClaudePrint({
    prompt,
    cwd: tmpdir(),
    source: "follow_terms",
    quiet: true,
  }).catch(() => null);
  const parsed = reply ? parseTerms(reply) : [];

  return parsed.length > 0 ? parsed : heuristicFeatureTerms(facts, issueTitles);
}

export function parseTerms(raw: string): string[] {
  const match = /\[[\s\S]*\]/.exec(raw);
  if (!match) {
    return [];
  }
  try {
    const list: unknown = JSON.parse(match[0]);

    return normalizeTerms(Array.isArray(list) ? list : []);
  } catch {
    return [];
  }
}

export function normalizeTerms(list: unknown[]): string[] {
  const out: string[] = [];
  for (const item of list) {
    const term = typeof item === "string" ? item.trim() : "";
    if (
      term.length >= 2 &&
      term.length <= 60 &&
      !out.some((t) => t.toLowerCase() === term.toLowerCase())
    ) {
      out.push(term);
    }
  }

  return out.slice(0, MAX_TERMS);
}

/** Whether a message mentions any of the terms, as whole words, case ignored. */
export function mentionsTerms(text: string, terms: string[]): string | null {
  const lower = text.toLowerCase();
  for (const term of terms) {
    const escaped = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(
        lower,
      )
    ) {
      return term;
    }
  }

  return null;
}
