/**
 * What a merge request's detail adds after its main query: award emoji (as
 * GitHub-style reactions) and the MRs stacked on or under it. Each is asked
 * separately and dropped on failure, so an older GitLab still shows the MR.
 */

import type {
  PullRequestDetail,
  PullRequestLink,
  PullRequestReaction,
  ReactionContent,
} from "../codeHost/prTypes";
import type { RepoRef } from "../codeHost/remoteUrl";
import { glabGraphql } from "./glab";
import { mrState } from "./mrState";

/** GitLab's emoji names for GitHub's eight reactions. */
export const AWARD_NAMES: Record<ReactionContent, string> = {
  THUMBS_UP: "thumbsup",
  THUMBS_DOWN: "thumbsdown",
  LAUGH: "laughing",
  HOORAY: "tada",
  CONFUSED: "confused",
  HEART: "heart",
  ROCKET: "rocket",
  EYES: "eyes",
};

const CONTENT_BY_NAME = new Map(
  Object.entries(AWARD_NAMES).map(([content, name]) => [
    name,
    content as ReactionContent,
  ]),
);

interface Award {
  name: string;
  user?: { username?: string } | null;
}

export function awardReactions(
  awards: Award[],
  viewer: string | null,
): PullRequestReaction[] {
  const out = new Map<ReactionContent, PullRequestReaction>();
  for (const award of awards) {
    const content = CONTENT_BY_NAME.get(award.name);
    if (!content) {
      continue;
    }
    const entry = out.get(content) ?? {
      content,
      count: 0,
      viewerHasReacted: false,
    };
    entry.count += 1;
    entry.viewerHasReacted ||= award.user?.username === viewer;
    out.set(content, entry);
  }

  return [...out.values()];
}

const AWARDS = "awardEmoji { nodes { name user { username } } }";

const REACTIONS_QUERY = `query($path: ID!, $iid: String!) {
  project(fullPath: $path) {
    mergeRequest(iid: $iid) {
      ${AWARDS}
      notes(last: 100) { nodes { id ${AWARDS} } }
    }
  }
}`;

const STACK_FIELDS = "nodes { iid title webUrl state draft }";

const STACK_QUERY = `query($path: ID!, $source: String!, $target: String!) {
  project(fullPath: $path) {
    on: mergeRequests(sourceBranches: [$target], state: opened, first: 5) { ${STACK_FIELDS} }
    by: mergeRequests(targetBranches: [$source], state: opened, first: 10) { ${STACK_FIELDS} }
  }
}`;

interface StackNode {
  draft: boolean;
  iid: string;
  state: string;
  title: string;
  webUrl: string;
}

function link(repo: string, node: StackNode): PullRequestLink {
  return {
    number: Number(node.iid),
    title: node.title,
    state: mrState(node.state),
    isDraft: node.draft,
    url: node.webUrl,
    repo,
  };
}

export async function fetchMrExtras(
  ref: RepoRef,
  detail: PullRequestDetail,
  viewer: string | null,
): Promise<{ detail: Partial<PullRequestDetail> }> {
  const [reactions, stack] = await Promise.all([
    glabGraphql<{
      project: {
        mergeRequest: {
          awardEmoji?: { nodes: Award[] } | null;
          notes?: {
            nodes: { awardEmoji?: { nodes: Award[] } | null; id: string }[];
          } | null;
        } | null;
      } | null;
    }>(ref.host, REACTIONS_QUERY, {
      path: ref.path,
      iid: String(detail.number),
    }).catch(() => null),
    glabGraphql<{
      project: {
        by?: { nodes: StackNode[] } | null;
        on?: { nodes: StackNode[] } | null;
      } | null;
    }>(ref.host, STACK_QUERY, {
      path: ref.path,
      source: detail.headRefName,
      target: detail.baseRefName,
    }).catch(() => null),
  ]);
  const mr = reactions?.project?.mergeRequest;
  const noteAwards = new Map(
    (mr?.notes?.nodes ?? []).map((n) => [n.id, n.awardEmoji?.nodes ?? []]),
  );
  const repo = detail.repoNameWithOwner;

  return {
    detail: {
      reactions: awardReactions(mr?.awardEmoji?.nodes ?? [], viewer),
      comments: detail.comments.map((c) => ({
        ...c,
        reactions: awardReactions(noteAwards.get(c.id) ?? [], viewer),
      })),
      stackedOn: (stack?.project?.on?.nodes ?? []).map((n) => link(repo, n)),
      stackedBy: (stack?.project?.by?.nodes ?? []).map((n) => link(repo, n)),
    },
  };
}
