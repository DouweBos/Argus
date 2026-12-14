/**
 * The last step of every code host's detail: Linear ids looked up, text turned
 * into blocks with pills, linked issues gathered, and the host's own facts
 * (last visit, which project holds the repo) added.
 */

import type {
  DetailExtras,
  PullRequestDetail,
  PullRequestLinkedIssue,
} from "./prTypes";
import { getLinearIssue, integrationStatus } from "../integrations/service";
import {
  linearIdCandidates,
  linearUrlIds,
  type TextContext,
  textBlocks,
} from "./prText";
import { lastVisit } from "./prVisits";
import { repoRootForSlug } from "./repos";

const MAX_LOOKUPS = 8;
const CACHE_MS = 10 * 60_000;
const linearCache = new Map<
  string,
  { at: number; issue: { title: string; url: string } | null }
>();

async function linearIssue(
  id: string,
): Promise<{ title: string; url: string } | null> {
  const hit = linearCache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return hit.issue;
  }
  try {
    const found = await getLinearIssue(id);
    const issue = found ? { title: found.title, url: found.url } : null;
    linearCache.set(id, { at: Date.now(), issue });

    return issue;
  } catch {
    return null;
  }
}

/**
 * Ids in linear.app links always count; a bare `ENG-123` only once Linear
 * confirms it, since `UTF-8` looks the same.
 */
export async function linearIssues(
  texts: string[],
  branch: string,
): Promise<Map<string, { title: string | null; url: string }>> {
  const out = new Map<string, { title: string | null; url: string }>();
  const fromUrls = linearUrlIds(texts);
  for (const [id, url] of fromUrls) {
    out.set(id, { title: null, url });
  }
  if (!integrationStatus("linear").connected) {
    return out;
  }
  const ids = [
    ...new Set([...fromUrls.keys(), ...linearIdCandidates(texts, branch)]),
  ].slice(0, MAX_LOOKUPS);
  const found = await Promise.all(ids.map(linearIssue));
  ids.forEach((id, i) => {
    const issue = found[i];
    if (issue) {
      out.set(id, issue);
    }
  });

  return out;
}

export async function finishDetail(
  detail: PullRequestDetail,
  extras: DetailExtras,
): Promise<PullRequestDetail> {
  const texts = [detail.body, ...detail.comments.map((c) => c.body)];
  const linear = await linearIssues(texts, detail.headRefName);
  const ctx: TextContext = {
    repo: detail.repoNameWithOwner,
    numbers: extras.numbers,
    mergeRequests: extras.mergeRequests,
    linear: new Map([...linear].map(([id, issue]) => [id, issue.title])),
  };
  const linkedLinear: PullRequestLinkedIssue[] = [...linear].map(
    ([id, issue]) => ({
      source: "linear",
      identifier: id,
      title: issue.title,
      url: issue.url,
      argusUrl: `argus://issues/${id}`,
    }),
  );

  return {
    ...detail,
    bodyBlocks: textBlocks(detail.body, ctx),
    comments: detail.comments.map((c) => ({
      ...c,
      bodyBlocks: textBlocks(c.body, ctx),
    })),
    linkedIssues: [...extras.closingIssues, ...linkedLinear],
    lastVisitedAt: lastVisit(detail.repoNameWithOwner, detail.number),
    repoRoot: await repoRootForSlug(detail.repoNameWithOwner),
  };
}
