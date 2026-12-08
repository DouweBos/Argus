/**
 * GitHub issues as something to start an agent from: search a project's
 * repository, and read one issue with its comments and screenshots, all
 * through `gh` so private repos work with the user's own sign-in.
 */

import type { GithubIssue, ImageAttachment } from "@argus/remote-protocol";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { preferredRepoRef } from "../codeHost/repos";

const execFileAsync = promisify(execFile);

const MAX_COMMENTS = 20;
const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);
const ISSUE_URL = /^https?:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)/i;
const MARKDOWN_IMAGE = /!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/g;
const HTML_IMAGE = /<img[^>]+src="(https:\/\/[^"]+)"/g;
const FIGMA_LINK =
  /https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto)\/[^\s)>\]"]+/g;

/** `owner/repo` of the project's GitHub origin, or null when it isn't on GitHub. */
export async function githubRepoSlug(repoRoot: string): Promise<string | null> {
  const ref = await preferredRepoRef(repoRoot);

  return ref?.kind === "github" ? ref.path : null;
}

/** `#42`, `42` or an issue link; the repo is the link's, else the project's. */
export function parseGithubIssueRef(
  ref: string,
): { repo: string | null; number: number } | null {
  const trimmed = ref.trim();
  const url = ISSUE_URL.exec(trimmed);
  if (url) {
    return { repo: url[1]!, number: Number(url[2]) };
  }
  const bare = /^#?(\d+)$/.exec(trimmed);

  return bare ? { repo: null, number: Number(bare[1]) } : null;
}

async function gh(args: string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      cwd,
      maxBuffer: 8 * 1024 * 1024,
    });

    return stdout;
  } catch (err) {
    const e = err as { code?: string; stderr?: string };
    if (e.code === "ENOENT") {
      throw "GitHub issues need the GitHub CLI (gh). Install it and run `gh auth login`.";
    }
    throw e.stderr?.trim().split("\n")[0] || "GitHub didn't answer. Try again.";
  }
}

interface GhIssueJson {
  number: number;
  title: string;
  url: string;
  labels: { name: string }[];
  author: { login: string } | null;
  updatedAt: string;
}

function toGithubIssue(i: GhIssueJson): GithubIssue {
  return {
    number: i.number,
    title: i.title,
    url: i.url,
    labels: i.labels.map((l) => l.name),
    author: i.author?.login ?? null,
    updatedAt: i.updatedAt,
  };
}

/**
 * Open issues in the project's GitHub repo: with no query, the ones assigned
 * to the signed-in user; a number or link finds that issue. Null when the
 * project isn't on GitHub.
 */
export async function searchGithubIssues(
  repoRoot: string,
  query: string,
  limit: number,
): Promise<GithubIssue[] | null> {
  const repo = await githubRepoSlug(repoRoot);
  if (!repo) {
    return null;
  }
  const fields = "number,title,url,labels,author,updatedAt";
  const ref = parseGithubIssueRef(query);
  if (ref) {
    const out = await gh(
      [
        "issue",
        "view",
        String(ref.number),
        "--repo",
        ref.repo ?? repo,
        "--json",
        fields,
      ],
      repoRoot,
    ).catch(() => null);

    return out ? [toGithubIssue(JSON.parse(out) as GhIssueJson)] : [];
  }
  const term = query.trim();
  const args = ["issue", "list", "--repo", repo, "--state", "open"];
  args.push(...(term ? ["--search", term] : ["--assignee", "@me"]));
  args.push("--limit", String(limit), "--json", fields);
  const parsed = JSON.parse(await gh(args, repoRoot)) as GhIssueJson[];

  return parsed.map(toGithubIssue);
}

interface GhIssueDetailJson extends GhIssueJson {
  body: string;
  state: string;
  comments: { author: { login: string } | null; body: string }[];
}

export interface GithubIssueContext {
  issue: GithubIssue & { repo: string };
  context: string;
  images: ImageAttachment[];
  designUrls: string[];
}

function issueText(issue: GhIssueDetailJson, repo: string): string {
  const labels = issue.labels.map((l) => l.name);
  const lines = [
    `## GitHub issue ${repo}#${issue.number}: ${issue.title}`,
    "",
    `${issue.url} · ${issue.state.toLowerCase()}${labels.length > 0 ? ` · ${labels.join(", ")}` : ""}`,
    "",
    issue.body.trim() || "_No description._",
  ];
  const comments = issue.comments.slice(-MAX_COMMENTS);
  if (comments.length > 0) {
    lines.push("", "### Comments");
    for (const c of comments) {
      lines.push("", `**${c.author?.login ?? "Someone"}:** ${c.body.trim()}`);
    }
  }

  return lines.join("\n");
}

function texts(issue: GhIssueDetailJson): string[] {
  return [issue.body, ...issue.comments.map((c) => c.body)];
}

/** Images embedded in the issue and its comments, in reading order, deduped. */
export function githubIssueImageUrls(bodies: string[]): string[] {
  const urls = bodies.flatMap((t) => [
    ...[...t.matchAll(MARKDOWN_IMAGE)].map((m) => m[1]!),
    ...[...t.matchAll(HTML_IMAGE)].map((m) => m[1]!),
  ]);

  return [...new Set(urls)];
}

export function githubIssueDesignUrls(bodies: string[]): string[] {
  const links = bodies.flatMap((t) => t.match(FIGMA_LINK) ?? []);

  // A link ending a sentence keeps its full stop otherwise.
  return [...new Set(links.map((l) => l.replace(/[.,;:!?]+$/, "")))];
}

/** Attachments on private repos need the user's token; other hosts never get it. */
async function fetchImage(
  url: string,
  token: string | null,
): Promise<ImageAttachment | null> {
  const host = new URL(url).hostname;
  const github =
    host === "github.com" || host.endsWith(".githubusercontent.com");
  const res = await fetch(url, {
    headers: github && token ? { authorization: `token ${token}` } : {},
    signal: AbortSignal.timeout(15_000),
  });
  const type = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!res.ok || !IMAGE_TYPES.has(type)) {
    return null;
  }
  const bytes = Buffer.from(await res.arrayBuffer());

  return bytes.length > MAX_IMAGE_BYTES
    ? null
    : { data: bytes.toString("base64"), media_type: type };
}

/** Throws a sentence when the project isn't on GitHub or has no such issue. */
export async function githubIssueContext(
  repoRoot: string,
  ref: string,
): Promise<GithubIssueContext> {
  const parsed = parseGithubIssueRef(ref);
  if (!parsed) {
    throw `"${ref}" isn't a GitHub issue number or link.`;
  }
  const repo = parsed.repo ?? (await githubRepoSlug(repoRoot));
  if (!repo) {
    throw "This project isn't on GitHub.";
  }
  const out = await gh(
    [
      "issue",
      "view",
      String(parsed.number),
      "--repo",
      repo,
      "--json",
      "number,title,url,labels,author,updatedAt,body,state,comments",
    ],
    repoRoot,
  );
  const issue = JSON.parse(out) as GhIssueDetailJson;
  const bodies = texts(issue);
  const token = await gh(["auth", "token"], repoRoot)
    .then((t) => t.trim() || null)
    .catch(() => null);
  // A screenshot that won't download shouldn't stop the agent starting.
  const images = await Promise.all(
    githubIssueImageUrls(bodies)
      .slice(0, MAX_IMAGES)
      .map((u) => fetchImage(u, token).catch(() => null)),
  );

  return {
    issue: { ...toGithubIssue(issue), repo },
    context: issueText(issue, repo),
    images: images.filter((i) => i !== null),
    designUrls: githubIssueDesignUrls(bodies),
  };
}
