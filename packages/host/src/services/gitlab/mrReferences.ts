/** The `#123` issues and `!123` merge requests a merge request's text mentions, resolved in its project. */

import type { NumberRef } from "../codeHost/prTypes";
import type { RepoRef } from "../codeHost/remoteUrl";
import { glabGraphql } from "./glab";
import { mrState } from "./mrState";

/** Enough for any real description; the rest stay plain text. */
const MAX_REFS = 30;

interface RefNode {
  draft?: boolean;
  state?: string;
  title?: string;
  webUrl?: string;
}

export function referencesQuery(issues: number[], mrs: number[]): string {
  const fields = [
    ...issues.map((n) => `i${n}: issue(iid: "${n}") { title state webUrl }`),
    ...mrs.map(
      (n) => `m${n}: mergeRequest(iid: "${n}") { title state draft webUrl }`,
    ),
  ];

  return `query($path: ID!) { project(fullPath: $path) { ${fields.join(" ")} } }`;
}

function toRef(
  node: RefNode | null | undefined,
  kind: NumberRef["kind"],
): NumberRef | null {
  if (!node?.title || !node.webUrl) {
    return null;
  }

  return {
    kind,
    title: node.title,
    // Issues are `opened` / `closed`, which `mrState` maps the same way.
    state: mrState(node.state ?? "opened"),
    isDraft: node.draft ?? false,
    url: node.webUrl,
  };
}

/** Never throws: a reference GitLab won't resolve stays plain text. */
export async function fetchMrReferences(
  ref: RepoRef,
  issueNumbers: number[],
  mrNumbers: number[],
): Promise<{
  mergeRequests: Map<number, NumberRef>;
  numbers: Map<number, NumberRef>;
}> {
  const numbers = new Map<number, NumberRef>();
  const mergeRequests = new Map<number, NumberRef>();
  const issues = issueNumbers.slice(0, MAX_REFS);
  const mrs = mrNumbers.slice(0, MAX_REFS);
  if (issues.length === 0 && mrs.length === 0) {
    return { numbers, mergeRequests };
  }
  const data = await glabGraphql<{
    project?: Record<string, RefNode | null> | null;
  }>(ref.host, referencesQuery(issues, mrs), { path: ref.path }).catch(
    () => null,
  );
  for (const n of issues) {
    const found = toRef(data?.project?.[`i${n}`], "issue");
    if (found) {
      numbers.set(n, found);
    }
  }
  for (const n of mrs) {
    const found = toRef(data?.project?.[`m${n}`], "pull_request");
    if (found) {
      mergeRequests.set(n, found);
    }
  }

  return { numbers, mergeRequests };
}
