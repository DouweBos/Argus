/** Reopening, readying, editing, reacting on a pull request and deleting its merged branch, through `gh`. */

import type { ReactionContent } from "../codeHost/prTypes";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function gh(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      maxBuffer: 1024 * 1024,
    });

    return stdout;
  } catch (err) {
    const e = err as { code?: unknown; message?: string; stderr?: string };
    if (e.code === "ENOENT") {
      throw "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
    }
    const msg = e.stderr?.trim() || e.message || String(err);
    if (/not logged into|authentication|401/i.test(msg)) {
      throw "Not authenticated with GitHub. Run `gh auth login` to sign in.";
    }
    throw msg;
  }
}

export async function ghPrReopen(
  owner: string,
  repo: string,
  number: number,
): Promise<void> {
  await gh(["pr", "reopen", String(number), "--repo", `${owner}/${repo}`]);
}

export async function ghPrReady(
  owner: string,
  repo: string,
  number: number,
): Promise<void> {
  await gh(["pr", "ready", String(number), "--repo", `${owner}/${repo}`]);
}

/** The head branch on the repo it lives in, which is a fork's for a PR from one. */
export async function ghPrDeleteBranch(
  owner: string,
  repo: string,
  number: number,
): Promise<void> {
  const head = (
    await gh([
      "api",
      `repos/${owner}/${repo}/pulls/${number}`,
      "--jq",
      '.head.repo.full_name + " " + .head.ref',
    ])
  ).trim();
  const cut = head.indexOf(" ");
  if (cut <= 0) {
    throw "The head branch's repository is gone.";
  }
  await gh([
    "api",
    "-X",
    "DELETE",
    `repos/${head.slice(0, cut)}/git/refs/heads/${head.slice(cut + 1)}`,
  ]);
}

export async function ghToggleReaction(
  subjectId: string,
  content: ReactionContent,
  reacted: boolean,
): Promise<void> {
  const mutation = reacted ? "removeReaction" : "addReaction";
  await gh([
    "api",
    "graphql",
    "-f",
    `query=mutation($id: ID!, $content: ReactionContent!) { ${mutation}(input: { subjectId: $id, content: $content }) { reaction { content } } }`,
    "-f",
    `id=${subjectId}`,
    "-f",
    `content=${content}`,
  ]);
}

export async function ghPrEditBody(
  owner: string,
  repo: string,
  number: number,
  body: string,
): Promise<void> {
  await gh([
    "api",
    "-X",
    "PATCH",
    `repos/${owner}/${repo}/pulls/${number}`,
    "-f",
    `body=${body}`,
  ]);
}
