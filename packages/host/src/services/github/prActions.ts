/**
 * Mutating GitHub PR actions — create, comment, merge, close — all via the
 * `gh` CLI. Each function throws a descriptive string when `gh` is not
 * installed or the user is not authenticated. Callers go through
 * `codeHost/pullRequests`, which refreshes session state afterwards.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type MergeStrategy = "merge" | "rebase" | "squash";

/**
 * Create a pull request via `gh pr create`.
 *
 * @param repoRoot - Absolute path to the repo's working tree. The `gh` CLI is
 *   invoked with `cwd = repoRoot` so it picks up the correct remote context
 *   without needing an explicit `--repo` flag (which would require us to know
 *   the slug up-front — but `gh` discovers it from the remote automatically).
 * @returns `{ url, number }` for the newly-created PR.
 */
export async function ghPrCreate(params: {
  base: string;
  body: string;
  draft: boolean;
  head: string;
  repoRoot: string;
  title: string;
}): Promise<{ number: number; url: string }> {
  const { repoRoot, title, body, base, head, draft } = params;
  const args = [
    "pr",
    "create",
    "--title",
    title,
    "--body",
    body,
    "--base",
    base,
    "--head",
    head,
  ];
  if (draft) {
    args.push("--draft");
  }

  let stdout: string;
  try {
    const result = await execFileAsync("gh", args, {
      cwd: repoRoot,
      maxBuffer: 1024 * 1024,
    });
    stdout = result.stdout;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("command not found") || msg.includes("ENOENT")) {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    if (
      msg.includes("not logged into") ||
      msg.includes("authentication") ||
      msg.includes("401")
    ) {
      throw "Not authenticated with GitHub. Run `gh auth login` to sign in.";
    }
    throw msg;
  }

  const url = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^https?:\/\/[^\s]+\/pull\/\d+/.test(line));
  if (!url) {
    throw `gh pr create did not return a PR URL. Output: ${stdout.trim()}`;
  }
  const match = /\/pull\/(\d+)/.exec(url);
  if (!match) {
    throw `Could not parse PR number from URL: ${url}`;
  }

  return { url, number: Number(match[1]) };
}

/**
 * Post a comment on an existing pull request.
 */
export async function ghPrComment(params: {
  body: string;
  number: number;
  owner: string;
  repo: string;
}): Promise<void> {
  const { owner, repo, number, body } = params;
  try {
    await execFileAsync(
      "gh",
      [
        "pr",
        "comment",
        String(number),
        "--body",
        body,
        "--repo",
        `${owner}/${repo}`,
      ],
      { maxBuffer: 1024 * 1024 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("command not found") || msg.includes("ENOENT")) {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    if (
      msg.includes("not logged into") ||
      msg.includes("authentication") ||
      msg.includes("401")
    ) {
      throw "Not authenticated with GitHub. Run `gh auth login` to sign in.";
    }
    throw msg;
  }
}

export interface GhPrMergeParams {
  number: number;
  owner: string;
  repo: string;
  strategy: MergeStrategy;
  /** Merge past branch protection: `--admin`. */
  bypass?: boolean;
}

export function ghPrMergeArgs(params: GhPrMergeParams): string[] {
  const { owner, repo, number, strategy, bypass } = params;

  return [
    "pr",
    "merge",
    String(number),
    `--${strategy}`,
    ...(bypass ? ["--admin"] : []),
    "--repo",
    `${owner}/${repo}`,
  ];
}

/** Merge a pull request using the given strategy. */
export async function ghPrMerge(params: GhPrMergeParams): Promise<void> {
  try {
    await execFileAsync("gh", ghPrMergeArgs(params), {
      maxBuffer: 1024 * 1024,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("command not found") || msg.includes("ENOENT")) {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    if (
      msg.includes("not logged into") ||
      msg.includes("authentication") ||
      msg.includes("401")
    ) {
      throw "Not authenticated with GitHub. Run `gh auth login` to sign in.";
    }
    throw msg;
  }
}

/**
 * Close a pull request without merging.
 */
export async function ghPrClose(params: {
  number: number;
  owner: string;
  repo: string;
}): Promise<void> {
  const { owner, repo, number } = params;
  try {
    await execFileAsync(
      "gh",
      ["pr", "close", String(number), "--repo", `${owner}/${repo}`],
      { maxBuffer: 1024 * 1024 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("command not found") || msg.includes("ENOENT")) {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    if (
      msg.includes("not logged into") ||
      msg.includes("authentication") ||
      msg.includes("401")
    ) {
      throw "Not authenticated with GitHub. Run `gh auth login` to sign in.";
    }
    throw msg;
  }
}

/** `gh` in a checkout, so it finds the repo (GitHub Enterprise too) from its remotes. */
async function ghInCheckout(cwd: string, args: string[]): Promise<void> {
  try {
    await execFileAsync("gh", args, { cwd, maxBuffer: 1024 * 1024 });
  } catch (err) {
    const e = err as { message?: string; stderr?: string };
    const msg = e.stderr?.trim() || e.message || String(err);
    if (msg.includes("ENOENT")) {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    throw msg;
  }
}

/** Point a pull request at a different base branch. */
export async function ghPrRetarget(
  cwd: string,
  number: number,
  base: string,
): Promise<void> {
  await ghInCheckout(cwd, ["pr", "edit", String(number), "--base", base]);
}

/** Merge a pull request from inside its checkout. */
export async function ghPrMergeInCheckout(
  cwd: string,
  number: number,
  strategy: MergeStrategy,
): Promise<void> {
  await ghInCheckout(cwd, ["pr", "merge", String(number), `--${strategy}`]);
}
