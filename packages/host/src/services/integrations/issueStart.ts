/**
 * What an agent started from a Linear or GitHub issue gets, for clients that
 * hand the host an issue rather than building the prompt themselves (the
 * phone and the Mac app).
 */

import type {
  DesignRef,
  ImageAttachment,
  LinearIssueContext,
  LinkedIssue,
} from "@argus/remote-protocol";
import { startPrompt } from "@argus/remote-protocol";
import { githubIssueContext, githubRepoSlug } from "../github/issueContext";
import { titleToBranchSlug } from "../session/git";
import { figmaApi, figmaDesignRef } from "./figma/service";
import { linearIssueContext } from "./service";

/** The issue's context, then the designs to match, then what the user typed (or a default ask). */
export function issueStartPrompt(
  context: LinearIssueContext,
  designs: DesignRef[],
  prompt: string,
): string {
  return startPrompt([context.context], designs, prompt);
}

export interface IssueStart {
  branch: string;
  description: string;
  linkedIssue: LinkedIssue;
  designRefs: DesignRef[];
  prompt: string;
  images: ImageAttachment[];
}

/** Figma links in the issue, resolved when Figma is connected; one that fails is dropped. */
async function issueDesigns(urls: string[]): Promise<DesignRef[]> {
  if (urls.length === 0 || !figmaApi()) {
    return [];
  }
  const refs = await Promise.all(
    urls.map((url) => figmaDesignRef(url).catch(() => null)),
  );

  return refs.filter((r) => r !== null);
}

/** Which tracker an issue ref is for; GitHub ones are read in `repoRoot`'s repository. */
export type IssueRef =
  | { ref: string; repoRoot: string; source: "github" }
  | { ref: string; source: "linear" };

/** The issue a start names, GitHub's winning when a client sends both. */
export function issueRefFor(
  repoRoot: string,
  linearIssue: string | undefined,
  githubIssue: string | undefined,
): IssueRef | null {
  if (githubIssue) {
    return { source: "github", ref: githubIssue, repoRoot };
  }

  return linearIssue ? { source: "linear", ref: linearIssue } : null;
}

/** `42-fix-the-login-crash`: GitHub has no branch name of its own to offer. */
export function githubIssueBranch(issueNumber: number, title: string): string {
  const slug = titleToBranchSlug(title).slice(0, 48).replace(/-+$/, "");

  return slug ? `${issueNumber}-${slug}` : String(issueNumber);
}

/** Throws a sentence when the tracker has no such issue. */
export async function prepareIssueStart(
  ref: IssueRef,
  prompt: string,
): Promise<IssueStart> {
  return ref.source === "github"
    ? prepareGithubStart(ref.repoRoot, ref.ref, prompt)
    : prepareLinearStart(ref.ref, prompt);
}

async function prepareGithubStart(
  repoRoot: string,
  ref: string,
  prompt: string,
): Promise<IssueStart> {
  const context = await githubIssueContext(repoRoot, ref);
  const { issue } = context;
  const designRefs = await issueDesigns(context.designUrls);
  // `Closes #N` only closes an issue in the PR's own repo; another needs its full name.
  const own =
    (await githubRepoSlug(repoRoot))?.toLowerCase() ===
    issue.repo.toLowerCase();
  const identifier = own ? `#${issue.number}` : `${issue.repo}#${issue.number}`;

  return {
    branch: githubIssueBranch(issue.number, issue.title),
    description: `${identifier} ${issue.title}`,
    linkedIssue: {
      source: "github",
      identifier,
      title: issue.title,
      url: issue.url,
    },
    designRefs,
    prompt: startPrompt([context.context], designRefs, prompt),
    images: context.images,
  };
}

async function prepareLinearStart(
  ref: string,
  prompt: string,
): Promise<IssueStart> {
  const context = await linearIssueContext(ref);
  if (!context) {
    throw `Linear has no issue ${ref}.`;
  }
  const { issue } = context;
  const designRefs = await issueDesigns(context.designUrls);

  return {
    branch: issue.branchName,
    description: `${issue.identifier} ${issue.title}`,
    linkedIssue: {
      source: "linear",
      identifier: issue.identifier,
      title: issue.title,
      url: issue.url,
    },
    designRefs,
    prompt: issueStartPrompt(context, designRefs, prompt),
    images: context.images,
  };
}
