/**
 * What a merge request's detail adds after its main query: award emoji (as
 * GitHub-style reactions), the MRs stacked on or under it, reviewers'
 * verdicts and who last edited the description and notes. Each is asked separately and dropped on failure, so an older
 * GitLab still shows the MR.
 */

import type {
  PullRequestDetail,
  PullRequestLink,
  PullRequestReaction,
  PullRequestReviewer,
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

// `mergeRequestInteraction.reviewState` needs GitLab 17; older servers reject the field.
const REVIEWS_QUERY = `query($path: ID!, $iid: String!) {
  project(fullPath: $path) {
    mergeRequest(iid: $iid) {
      reviewers { nodes { username mergeRequestInteraction { reviewState } } }
    }
  }
}`;

interface ReviewerNode {
  mergeRequestInteraction?: { reviewState?: string | null } | null;
  username?: string;
}

const REVIEWER_STATES: Record<string, PullRequestReviewer["state"]> = {
  REQUESTED_CHANGES: "CHANGES_REQUESTED",
  APPROVED: "APPROVED",
  REVIEWED: "COMMENTED",
};

/** Requested reviewers given the verdict GitLab records for them; approvals stay. */
export function withReviewStates(
  reviewers: PullRequestReviewer[],
  nodes: ReviewerNode[],
): PullRequestReviewer[] {
  const states = new Map(
    nodes.map((n) => [n.username, n.mergeRequestInteraction?.reviewState]),
  );

  return reviewers.map((r) => {
    const state = REVIEWER_STATES[states.get(r.login) ?? ""];

    return r.state === "REQUESTED" && state ? { ...r, state } : r;
  });
}

const EDITED = "lastEditedAt lastEditedBy { username }";

const EDITS_QUERY = `query($path: ID!, $iid: String!) {
  project(fullPath: $path) {
    mergeRequest(iid: $iid) {
      ${EDITED}
      notes(last: 100) { nodes { id ${EDITED} } }
    }
  }
}`;

interface Edited {
  lastEditedAt?: string | null;
  lastEditedBy?: { username?: string } | null;
}

/** GitHub's shape: no editor without an edit. */
function edited(node: Edited | undefined): {
  lastEditedAt: string | null;
  lastEditedBy: string | null;
} {
  const at = node?.lastEditedAt ?? null;

  return {
    lastEditedAt: at,
    lastEditedBy: at ? (node?.lastEditedBy?.username ?? null) : null,
  };
}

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
  const vars = { path: ref.path, iid: String(detail.number) };
  const [reactions, stack, reviews, edits] = await Promise.all([
    glabGraphql<{
      project: {
        mergeRequest: {
          awardEmoji?: { nodes: Award[] } | null;
          notes?: {
            nodes: { awardEmoji?: { nodes: Award[] } | null; id: string }[];
          } | null;
        } | null;
      } | null;
    }>(ref.host, REACTIONS_QUERY, vars).catch(() => null),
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
    glabGraphql<{
      project: {
        mergeRequest: { reviewers?: { nodes: ReviewerNode[] } | null } | null;
      } | null;
    }>(ref.host, REVIEWS_QUERY, vars).catch(() => null),
    glabGraphql<{
      project: {
        mergeRequest:
          | (Edited & {
              notes?: { nodes: (Edited & { id: string })[] } | null;
            })
          | null;
      } | null;
    }>(ref.host, EDITS_QUERY, vars).catch(() => null),
  ]);
  const mr = reactions?.project?.mergeRequest;
  const noteAwards = new Map(
    (mr?.notes?.nodes ?? []).map((n) => [n.id, n.awardEmoji?.nodes ?? []]),
  );
  const editedMr = edits?.project?.mergeRequest;
  const noteEdits = new Map(
    (editedMr?.notes?.nodes ?? []).map((n) => [n.id, n]),
  );
  const repo = detail.repoNameWithOwner;
  const reviewers = withReviewStates(
    detail.reviewers,
    reviews?.project?.mergeRequest?.reviewers?.nodes ?? [],
  );

  return {
    detail: {
      reactions: awardReactions(mr?.awardEmoji?.nodes ?? [], viewer),
      comments: detail.comments.map((c) => ({
        ...c,
        reactions: awardReactions(noteAwards.get(c.id) ?? [], viewer),
        ...(noteEdits.has(c.id) ? edited(noteEdits.get(c.id)) : {}),
      })),
      ...(editedMr ? edited(editedMr) : {}),
      stackedOn: (stack?.project?.on?.nodes ?? []).map((n) => link(repo, n)),
      stackedBy: (stack?.project?.by?.nodes ?? []).map((n) => link(repo, n)),
      reviewers,
      reviewDecision: reviewers.some((r) => r.state === "CHANGES_REQUESTED")
        ? "CHANGES_REQUESTED"
        : detail.reviewDecision,
    },
  };
}
