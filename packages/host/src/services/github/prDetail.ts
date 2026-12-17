/**
 * Fetch a single pull request's detail (description, files, checks, comments,
 * reviewers, reactions) via `gh api graphql`, then the `#123`s it mentions and
 * the PRs stacked on it in a second query. A section the response lacks (e.g.
 * no checks configured) comes back empty.
 */

import type {
  Actor,
  CheckNode,
  LinkNode,
  PrDetailGraphQL,
  PullRequestNode,
  ReactionGroupNode,
  TimelineNode,
} from "./prDetailQuery";
import type {
  CheckConclusion,
  CheckStatus,
  InlineReviewComment,
  PullRequestCheck,
  PullRequestComment,
  PullRequestCommit,
  PullRequestDetail,
  PullRequestLink,
  PullRequestPerson,
  PullRequestReaction,
  PullRequestReviewer,
  ReactionContent,
} from "../codeHost/prTypes";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { finishDetail } from "../codeHost/prFinish";
import { referencedNumbers } from "../codeHost/prText";
import { PR_DETAIL_QUERY } from "./prDetailQuery";
import { fetchGithubExtras } from "./prExtras";

export type {
  CheckConclusion,
  CheckStatus,
  InlineReviewComment,
  PullRequestCheck,
  PullRequestComment,
  PullRequestCommit,
  PullRequestDetail,
  PullRequestFile,
} from "../codeHost/prTypes";
export type { CommentSubNode, TimelineNode } from "./prDetailQuery";

const execFileAsync = promisify(execFile);

async function gh(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("gh", args, {
    maxBuffer: 20 * 1024 * 1024,
  });

  return stdout;
}

function mapCheck(node: CheckNode): PullRequestCheck | null {
  const isRequired = node.isRequired ?? false;
  if (node.__typename === "CheckRun") {
    return {
      name: node.name ?? "check",
      status: (node.status?.toLowerCase() as CheckStatus | undefined) ?? null,
      conclusion:
        (node.conclusion?.toLowerCase() as CheckConclusion | undefined) ?? null,
      detailsUrl: node.detailsUrl ?? null,
      description: null,
      isRequired,
    };
  }
  if (node.__typename === "StatusContext") {
    const state = node.state?.toLowerCase() ?? null;
    let conclusion: CheckConclusion | null = null;
    let status: CheckStatus | null = null;
    if (state === "success") {
      conclusion = "success";
      status = "completed";
    } else if (state === "failure" || state === "error") {
      conclusion = "failure";
      status = "completed";
    } else if (state === "pending") {
      status = "pending";
    }

    return {
      name: node.context ?? "status",
      status,
      conclusion,
      detailsUrl: node.targetUrl ?? null,
      description: node.description ?? null,
      isRequired,
    };
  }

  return null;
}

const REACTION_CONTENT = new Set<string>([
  "THUMBS_UP",
  "THUMBS_DOWN",
  "LAUGH",
  "HOORAY",
  "CONFUSED",
  "HEART",
  "ROCKET",
  "EYES",
]);

export function mapReactions(
  groups: ReactionGroupNode[] | null | undefined,
): PullRequestReaction[] {
  return (groups ?? [])
    .filter((g) => REACTION_CONTENT.has(g.content))
    .map((g) => ({
      content: g.content as ReactionContent,
      count: g.reactors?.totalCount ?? 0,
      viewerHasReacted: g.viewerHasReacted,
    }))
    .filter((r) => r.count > 0);
}

export interface MapCommentsOptions {
  /** Who opened the PR, for the "Author" badge. */
  prAuthor?: string | null;
  /** Inline comment ids whose thread is resolved. */
  resolved?: Set<string>;
}

export function mapComments(
  nodes: TimelineNode[],
  options: MapCommentsOptions = {},
): PullRequestComment[] {
  const { prAuthor = null, resolved = new Set<string>() } = options;
  const out: PullRequestComment[] = [];
  for (const node of nodes) {
    const author = node.author?.login ?? null;
    const base = {
      id: node.id ?? "",
      body: node.body ?? "",
      bodyHtml: node.bodyHTML ?? "",
      createdAt: node.createdAt ?? "",
      url: node.url ?? "",
      author,
      authorAvatarUrl: node.author?.avatarUrl ?? null,
      bodyBlocks: [],
      reactions: mapReactions(node.reactionGroups),
      isAuthor: author !== null && author === prAuthor,
      lastEditedBy: node.lastEditedAt ? (node.editor?.login ?? null) : null,
      lastEditedAt: node.lastEditedAt ?? null,
    };
    if (node.__typename === "IssueComment") {
      out.push({ ...base, kind: "issue" });
    } else if (node.__typename === "PullRequestReview") {
      // One timeline entry per review, as GitHub shows it: the verdict, the
      // optional body, then its line comments grouped beneath.
      const inlineComments: InlineReviewComment[] = (
        node.comments?.nodes ?? []
      ).map((sub) => ({
        id: sub.id,
        body: sub.body,
        bodyHtml: sub.bodyHTML,
        createdAt: sub.createdAt,
        url: sub.url,
        path: sub.path ?? null,
        line: sub.line ?? sub.originalLine ?? null,
        isResolved: resolved.has(sub.id),
      }));
      const hasBody = (node.body ?? "").trim() !== "";
      // GitHub auto-creates an empty COMMENTED review around inline replies;
      // every other state keeps its badge even without a body.
      const isBareCommented =
        node.state === "COMMENTED" && !hasBody && inlineComments.length === 0;
      if (!isBareCommented) {
        out.push({
          ...base,
          kind: "review",
          reviewState: node.state,
          inlineComments:
            inlineComments.length > 0 ? inlineComments : undefined,
        });
      }
    }
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  return out;
}

function person(actor: Actor | null | undefined): PullRequestPerson | null {
  return actor?.login
    ? { login: actor.login, avatarUrl: actor.avatarUrl ?? null }
    : null;
}

/** Latest verdicts first, then whoever is still requested. */
export function mapReviewers(pr: PullRequestNode): PullRequestReviewer[] {
  const out = new Map<string, PullRequestReviewer>();
  for (const review of pr.latestReviews?.nodes ?? []) {
    const who = person(review.author);
    if (!who || who.login === pr.author?.login) {
      continue;
    }
    const state = review.state === "PENDING" ? null : review.state;
    if (state) {
      out.set(who.login, {
        ...who,
        state: state as PullRequestReviewer["state"],
      });
    }
  }
  for (const request of pr.reviewRequests?.nodes ?? []) {
    const r = request.requestedReviewer;
    const login = r?.login ?? r?.name;
    if (login) {
      // Re-requested after a review: they owe a new one.
      out.set(login, {
        login,
        avatarUrl: r?.avatarUrl ?? null,
        state: "REQUESTED",
      });
    }
  }

  return [...out.values()];
}

function link(node: LinkNode, fallbackRepo: string): PullRequestLink {
  return {
    number: node.number,
    title: node.title,
    state: node.state,
    isDraft: node.isDraft ?? false,
    url: node.url,
    repo: node.repository?.nameWithOwner ?? fallbackRepo,
  };
}

/** The detail as GitHub states it, before references are linked. */
export function mapPullRequest(
  pr: PullRequestNode,
  viewer: string | null,
): PullRequestDetail {
  // statusCheckRollup sits on the head commit — the last one fetched (oldest → newest).
  const headCommit = pr.commits.nodes[pr.commits.nodes.length - 1]?.commit;
  const checks = (headCommit?.statusCheckRollup?.contexts.nodes ?? [])
    .map(mapCheck)
    .filter((c): c is PullRequestCheck => c !== null);
  const commitList: PullRequestCommit[] = pr.commits.nodes
    .slice()
    .reverse()
    .map(({ commit }) => ({
      oid: commit.oid,
      abbreviatedOid: commit.abbreviatedOid,
      message: commit.message,
      committedDate: commit.committedDate,
      url: commit.url,
      author: commit.author?.user?.login ?? commit.author?.name ?? null,
      authorAvatarUrl: commit.author?.avatarUrl ?? null,
      statusRollup: commit.statusCheckRollup?.state?.toLowerCase() ?? null,
    }));
  const threads = pr.reviewThreads?.nodes ?? [];
  const resolved = new Set(
    threads
      .filter((t) => t.isResolved)
      .flatMap((t) => t.comments.nodes.map((c) => c.id)),
  );
  const repo = pr.repository.nameWithOwner;

  return {
    nodeId: pr.id,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    isDraft: pr.isDraft,
    merged: pr.merged,
    mergeable: pr.mergeable,
    createdAt: pr.createdAt,
    updatedAt: pr.updatedAt,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changedFiles,
    commits: pr.commits.totalCount,
    commitList,
    headRefName: pr.headRefName,
    baseRefName: pr.baseRefName,
    body: pr.body ?? "",
    bodyHtml: pr.bodyHTML ?? "",
    author: pr.author?.login ?? null,
    authorAvatarUrl: pr.author?.avatarUrl ?? null,
    repoNameWithOwner: repo,
    repoUrl: pr.repository.url,
    labels: pr.labels.nodes.map((l) => l.name),
    files: pr.files.nodes,
    checks,
    comments: mapComments(pr.timelineItems.nodes, {
      prAuthor: pr.author?.login ?? null,
      resolved,
    }),
    bodyBlocks: [],
    reactions: mapReactions(pr.reactionGroups),
    lastEditedBy: pr.lastEditedAt ? (pr.editor?.login ?? null) : null,
    lastEditedAt: pr.lastEditedAt ?? null,
    viewerLogin: viewer,
    viewerCanEdit: pr.viewerCanUpdate ?? false,
    viewerCanBypass: pr.viewerCanMergeAsAdmin ?? false,
    reviewDecision: pr.reviewDecision ?? null,
    reviewers: mapReviewers(pr),
    assignees: (pr.assignees?.nodes ?? [])
      .map(person)
      .filter((p) => p !== null),
    participants: (pr.participants?.nodes ?? [])
      .map(person)
      .filter((p) => p !== null),
    linkedIssues: [],
    stackedOn: (pr.baseRef?.associatedPullRequests?.nodes ?? [])
      .filter((n) => (n.repository?.nameWithOwner ?? repo) === repo)
      .map((n) => link(n, repo)),
    stackedBy: [],
    unresolvedThreads: threads.filter((t) => !t.isResolved).length,
    headRefExists: pr.headRef != null,
    lastVisitedAt: null,
    repoRoot: null,
  };
}

/**
 * Fetch the raw unified diff for a PR — the same bytes `git diff` would
 * produce locally — via the GitHub REST API.
 */
export async function getPullRequestDiff(
  owner: string,
  repo: string,
  number: number,
): Promise<string> {
  const { stdout } = await execFileAsync(
    "gh",
    [
      "api",
      `/repos/${owner}/${repo}/pulls/${number}`,
      "-H",
      "Accept: application/vnd.github.v3.diff",
    ],
    { maxBuffer: 50 * 1024 * 1024 },
  );

  return stdout;
}

export async function getPullRequestDetail(
  owner: string,
  repo: string,
  number: number,
): Promise<PullRequestDetail> {
  const missing = `There is no pull request #${number} in ${owner}/${repo}`;
  // execFile's own message holds the whole command line, query included.
  const stdout = await gh([
    "api",
    "graphql",
    "-f",
    `query=${PR_DETAIL_QUERY}`,
    "-F",
    `owner=${owner}`,
    "-F",
    `repo=${repo}`,
    "-F",
    `number=${number}`,
  ]).catch((e: { stderr?: string }) => {
    const stderr = e.stderr?.trim() || "gh failed";
    throw new Error(
      /Could not resolve to a PullRequest/i.test(stderr) ? missing : stderr,
    );
  });
  const parsed = JSON.parse(stdout) as PrDetailGraphQL;
  const pr = parsed.data?.repository?.pullRequest;
  if (!pr) {
    throw new Error(missing);
  }
  const detail = mapPullRequest(pr, parsed.data.viewer?.login ?? null);
  const numbers = referencedNumbers([
    detail.body,
    ...detail.comments.map((c) => c.body),
  ]).filter((n) => n !== number);
  const extras = await fetchGithubExtras(
    owner,
    repo,
    detail.headRefName,
    numbers,
  );
  detail.stackedBy = extras.stackedBy;

  return finishDetail(detail, {
    numbers: extras.numbers,
    closingIssues: (pr.closingIssuesReferences?.nodes ?? []).map((n) => ({
      source: "github" as const,
      identifier:
        (n.repository?.nameWithOwner ?? detail.repoNameWithOwner) ===
        detail.repoNameWithOwner
          ? `#${n.number}`
          : `${n.repository?.nameWithOwner}#${n.number}`,
      title: n.title,
      url: n.url,
      argusUrl: null,
    })),
  });
}
