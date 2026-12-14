/**
 * What a pull request's detail needs that its own query can't ask for: the
 * `#123`s its text mentions, and the open PRs based on its head branch.
 */

import type { NumberRef, PullRequestLink } from "../codeHost/prTypes";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Enough for any real description; the rest stay plain `#123`. */
const MAX_NUMBERS = 30;
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; ref: NumberRef | null }>();

interface RefNode {
  __typename?: string;
  isDraft?: boolean;
  state?: string;
  title?: string;
  url?: string;
}

interface ExtrasGraphQL {
  data?: {
    repository?: {
      [alias: string]: unknown;
      stackedBy?: {
        nodes: {
          isDraft: boolean;
          number: number;
          state: string;
          title: string;
          url: string;
        }[];
      } | null;
    } | null;
  };
}

export interface GithubExtras {
  numbers: Map<number, NumberRef>;
  stackedBy: PullRequestLink[];
}

export function extrasQuery(numbers: number[]): string {
  const refs = numbers
    .map(
      (n) =>
        `n${n}: issueOrPullRequest(number: ${n}) { __typename ... on PullRequest { title state isDraft url } ... on Issue { title state url } }`,
    )
    .join("\n");

  return `query($owner: String!, $repo: String!, $head: String!) {
    repository(owner: $owner, name: $repo) {
      stackedBy: pullRequests(baseRefName: $head, states: [OPEN], first: 10) {
        nodes { number title url state isDraft }
      }
      ${refs}
    }
  }`;
}

function toRef(node: RefNode | null | undefined): NumberRef | null {
  if (!node?.title || !node.url) {
    return null;
  }

  return {
    kind: node.__typename === "PullRequest" ? "pull_request" : "issue",
    title: node.title,
    state: node.state ?? "OPEN",
    isDraft: node.isDraft ?? false,
    url: node.url,
  };
}

/** `gh` exits non-zero on a partial error (a `#123` that doesn't exist) but still prints the data. */
async function graphql(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", ["api", "graphql", ...args], {
      maxBuffer: 5 * 1024 * 1024,
    });

    return stdout;
  } catch (err) {
    return (err as { stdout?: string }).stdout ?? "";
  }
}

/** Never throws: a reference left unresolved stays plain text. */
export async function fetchGithubExtras(
  owner: string,
  repo: string,
  head: string,
  numbers: number[],
): Promise<GithubExtras> {
  const slug = `${owner}/${repo}`.toLowerCase();
  const out = new Map<number, NumberRef>();
  const missing: number[] = [];
  for (const n of numbers.slice(0, MAX_NUMBERS)) {
    const hit = cache.get(`${slug}#${n}`);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      if (hit.ref) {
        out.set(n, hit.ref);
      }
    } else {
      missing.push(n);
    }
  }
  const stdout = await graphql([
    "-f",
    `query=${extrasQuery(missing)}`,
    "-F",
    `owner=${owner}`,
    "-F",
    `repo=${repo}`,
    "-f",
    `head=${head}`,
  ]);
  let repository: NonNullable<ExtrasGraphQL["data"]>["repository"] = null;
  try {
    repository = (JSON.parse(stdout) as ExtrasGraphQL).data?.repository ?? null;
  } catch {
    return { numbers: out, stackedBy: [] };
  }
  for (const n of missing) {
    const ref = toRef(repository?.[`n${n}`] as RefNode | undefined);
    if (repository) {
      cache.set(`${slug}#${n}`, { at: Date.now(), ref });
    }
    if (ref) {
      out.set(n, ref);
    }
  }
  const stackedBy = (repository?.stackedBy?.nodes ?? []).map((node) => ({
    number: node.number,
    title: node.title,
    state: node.state,
    isDraft: node.isDraft,
    url: node.url,
    repo: `${owner}/${repo}`,
  }));

  return { numbers: out, stackedBy };
}
