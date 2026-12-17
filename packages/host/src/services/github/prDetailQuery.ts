/** The GraphQL `getPullRequestDetail` sends, and the shape it answers with. */

export interface Actor {
  avatarUrl?: string;
  login?: string;
}

export interface ReactionGroupNode {
  content: string;
  reactors?: { totalCount: number } | null;
  viewerHasReacted: boolean;
}

export interface CommentSubNode {
  author?: Actor | null;
  body: string;
  bodyHTML: string;
  createdAt: string;
  id: string;
  line?: number | null;
  originalLine?: number | null;
  path?: string | null;
  url: string;
}

export interface TimelineNode {
  __typename: string;
  author?: Actor | null;
  body?: string;
  bodyHTML?: string;
  comments?: { nodes: CommentSubNode[] };
  createdAt?: string;
  editor?: Actor | null;
  id?: string;
  lastEditedAt?: string | null;
  reactionGroups?: ReactionGroupNode[] | null;
  state?: string;
  url?: string;
}

export interface CheckNode {
  __typename: string;
  conclusion?: string | null;
  context?: string;
  description?: string | null;
  detailsUrl?: string | null;
  isRequired?: boolean | null;
  name?: string;
  state?: string | null;
  status?: string | null;
  targetUrl?: string | null;
}

export interface LinkNode {
  isDraft?: boolean;
  number: number;
  repository?: { nameWithOwner: string } | null;
  state: string;
  title: string;
  url: string;
}

interface CommitNode {
  commit: {
    abbreviatedOid: string;
    author: {
      avatarUrl?: string;
      user?: { login?: string } | null;
      name?: string;
    } | null;
    committedDate: string;
    message: string;
    oid: string;
    statusCheckRollup: {
      contexts: { nodes: CheckNode[] };
      state: string;
    } | null;
    url: string;
  };
}

export interface PullRequestNode {
  additions: number;
  assignees?: { nodes: Actor[] } | null;
  author: Actor | null;
  baseRef?: { associatedPullRequests?: { nodes: LinkNode[] } | null } | null;
  baseRefName: string;
  body: string;
  bodyHTML: string;
  changedFiles: number;
  closingIssuesReferences?: { nodes: LinkNode[] } | null;
  commits: { nodes: CommitNode[]; totalCount: number };
  createdAt: string;
  deletions: number;
  editor?: Actor | null;
  files: {
    nodes: {
      additions: number;
      changeType: string;
      deletions: number;
      path: string;
    }[];
  };
  headRef?: { id: string } | null;
  headRefName: string;
  id: string;
  isDraft: boolean;
  labels: { nodes: { name: string }[] };
  lastEditedAt?: string | null;
  latestReviews?: { nodes: { author?: Actor | null; state: string }[] } | null;
  mergeable: string;
  merged: boolean;
  number: number;
  participants?: { nodes: Actor[] } | null;
  reactionGroups?: ReactionGroupNode[] | null;
  repository: { nameWithOwner: string; url: string };
  reviewDecision?: string | null;
  reviewRequests?: {
    nodes: {
      requestedReviewer?:
        | (Actor & { __typename?: string; name?: string })
        | null;
    }[];
  } | null;
  reviewThreads?: {
    nodes: { comments: { nodes: { id: string }[] }; isResolved: boolean }[];
  } | null;
  state: string;
  timelineItems: { nodes: TimelineNode[] };
  title: string;
  updatedAt: string;
  url: string;
  viewerCanUpdate?: boolean | null;
  viewerCanMergeAsAdmin?: boolean | null;
}

export interface PrDetailGraphQL {
  data: {
    repository: { pullRequest: PullRequestNode | null } | null;
    viewer?: { login: string } | null;
  };
}

const REACTIONS =
  "reactionGroups { content viewerHasReacted reactors { totalCount } }";

export const PR_DETAIL_QUERY = `
  query($owner: String!, $repo: String!, $number: Int!) {
    viewer { login }
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        id number title url state isDraft merged mergeable reviewDecision
        createdAt updatedAt lastEditedAt editor { login } viewerCanUpdate
        viewerCanMergeAsAdmin
        additions deletions changedFiles
        headRefName baseRefName
        headRef { id }
        baseRef {
          associatedPullRequests(states: [OPEN], first: 5) {
            nodes { number title url state isDraft repository { nameWithOwner } }
          }
        }
        body
        bodyHTML
        ${REACTIONS}
        author { login avatarUrl }
        repository { nameWithOwner url }
        labels(first: 30) { nodes { name } }
        assignees(first: 20) { nodes { login avatarUrl } }
        participants(first: 30) { nodes { login avatarUrl } }
        reviewRequests(first: 20) {
          nodes {
            requestedReviewer {
              __typename
              ... on User { login avatarUrl }
              ... on Bot { login avatarUrl }
              ... on Team { name avatarUrl }
            }
          }
        }
        latestReviews(first: 30) { nodes { state author { login avatarUrl } } }
        closingIssuesReferences(first: 10) {
          nodes { number title url state repository { nameWithOwner } }
        }
        reviewThreads(first: 100) {
          nodes { isResolved comments(first: 50) { nodes { id } } }
        }
        files(first: 100) { nodes { path additions deletions changeType } }
        commits(last: 100) {
          totalCount
          nodes {
            commit {
              oid
              abbreviatedOid
              message
              committedDate
              url
              author {
                name
                avatarUrl
                user { login }
              }
              statusCheckRollup {
                state
                contexts(first: 100) {
                  nodes {
                    __typename
                    ... on CheckRun {
                      name
                      status
                      conclusion
                      detailsUrl
                      isRequired(pullRequestNumber: $number)
                    }
                    ... on StatusContext {
                      context
                      state
                      description
                      targetUrl
                      isRequired(pullRequestNumber: $number)
                    }
                  }
                }
              }
            }
          }
        }
        timelineItems(last: 100, itemTypes: [ISSUE_COMMENT, PULL_REQUEST_REVIEW]) {
          nodes {
            __typename
            ... on IssueComment {
              id url body bodyHTML createdAt lastEditedAt
              editor { login }
              author { login avatarUrl }
              ${REACTIONS}
            }
            ... on PullRequestReview {
              id url body bodyHTML state createdAt lastEditedAt
              editor { login }
              author { login avatarUrl }
              ${REACTIONS}
              comments(first: 50) {
                nodes {
                  id url body bodyHTML createdAt path line originalLine
                  author { login avatarUrl }
                }
              }
            }
          }
        }
      }
    }
  }
`;
