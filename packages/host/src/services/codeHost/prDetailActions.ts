/**
 * What a pull request's screen does beyond commenting and merging: reopen,
 * ready for review, edit the description, react, delete the merged branch, hand its conflicts to a
 * session, and remember the look. Every client calls these, so the host
 * counts them.
 */

import type { ReactionContent } from "./prTypes";
import type { RepoRef } from "./remoteUrl";
import type { EventMap } from "../../telemetryEvents";
import { appState } from "../../state";
import { sessionPullRequestMayHaveChanged } from "../github/sessionPullRequests";
import { startAgentWhenReady } from "../remote/startWhenReady";
import { createSession } from "../session/manager";
import { capture } from "../telemetry/telemetry";
import { codeHost } from "./hosts";
import { recordVisit } from "./prVisits";
import { repoRootForSlug, resolveRepoSlug } from "./repos";

type Action = EventMap["pull_request_detail_acted"]["action"];

async function acted<T>(
  owner: string,
  repo: string,
  action: Action,
  run: (host: ReturnType<typeof codeHost>, ref: RepoRef) => Promise<T>,
): Promise<T> {
  const ref = await resolveRepoSlug(`${owner}/${repo}`);
  try {
    const out = await run(codeHost(ref.kind), ref);
    capture("pull_request_detail_acted", {
      action,
      host: ref.kind,
      success: true,
    });

    return out;
  } catch (e) {
    capture("pull_request_detail_acted", {
      action,
      host: ref.kind,
      success: false,
    });
    throw e;
  }
}

export interface PullRequestTarget {
  number: number;
  owner: string;
  repo: string;
}

export async function reopenPullRequest(p: PullRequestTarget): Promise<void> {
  await acted(p.owner, p.repo, "reopen", (host, ref) =>
    host.reopen(ref, p.number),
  );
  sessionPullRequestMayHaveChanged();
}

export async function readyPullRequest(p: PullRequestTarget): Promise<void> {
  await acted(p.owner, p.repo, "ready_for_review", (host, ref) =>
    host.ready(ref, p.number),
  );
  sessionPullRequestMayHaveChanged();
}

export async function editPullRequestBody(
  p: PullRequestTarget & { body: string },
): Promise<void> {
  await acted(p.owner, p.repo, "edit_description", (host, ref) =>
    host.editBody(ref, p.number, p.body),
  );
}

export async function deletePullRequestBranch(
  p: PullRequestTarget,
): Promise<void> {
  await acted(p.owner, p.repo, "delete_branch", (host, ref) =>
    host.deleteBranch(ref, p.number),
  );
}

export async function togglePullRequestReaction(
  p: PullRequestTarget & {
    content: ReactionContent;
    reacted: boolean;
    subjectId: string;
  },
): Promise<void> {
  await acted(p.owner, p.repo, "react", (host, ref) =>
    host.react(ref, p.subjectId, p.content, p.reacted),
  );
}

export function markPullRequestVisited(p: PullRequestTarget): void {
  recordVisit(`${p.owner}/${p.repo}`, p.number);
}

/** What the agent is asked; it commits the merge and leaves pushing to the person. */
export function resolveConflictsPrompt(pr: {
  base: string;
  head: string;
  number: number;
  title: string;
}): string {
  return [
    `Pull request #${pr.number} (${pr.title}) conflicts with \`${pr.base}\`.`,
    `Fetch and merge the latest \`${pr.base}\` into \`${pr.head}\`, resolve every conflict so both sides' changes keep working, run the project's checks, and commit the merge.`,
    "Don't push: I'll review the resolution first.",
  ].join("\n\n");
}

/**
 * A session on the PR's head branch (or the one already on it) with an agent
 * asked to merge the base in. Needs the repo open as a project.
 */
export async function resolvePullRequestConflicts(
  p: PullRequestTarget,
): Promise<{ sessionId: string }> {
  const slug = `${p.owner}/${p.repo}`;

  return acted(p.owner, p.repo, "resolve_in_session", async (host, ref) => {
    const repoRoot = await repoRootForSlug(slug);
    if (!repoRoot) {
      throw `No open project holds ${slug}. Add it to Argus to resolve conflicts in a session.`;
    }
    const detail = await host.detail(ref, p.number);
    const prompt = resolveConflictsPrompt({
      number: p.number,
      title: detail.title,
      head: detail.headRefName,
      base: detail.baseRefName,
    });
    const existing = [...appState.sessions.values()].find(
      (s) =>
        s.repo_root === repoRoot &&
        s.kind !== "project_root" &&
        s.branch === detail.headRefName,
    );
    const session =
      existing ??
      (await createSession(
        repoRoot,
        detail.headRefName,
        `Resolve conflicts in #${p.number}: ${detail.title}\n\n${detail.url}`,
        true,
        detail.baseRefName,
      ));
    startAgentWhenReady(session.id, prompt).catch(() => {});

    return { sessionId: session.id };
  });
}
