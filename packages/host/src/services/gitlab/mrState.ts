/** GitLab's words for a merge request's state, in GitHub's. */

/** `opened` → `OPEN`, and so on; a locked MR is closed to discussion. */
export function mrState(state: string): "CLOSED" | "MERGED" | "OPEN" {
  if (state === "merged") {
    return "MERGED";
  }

  return state === "opened" ? "OPEN" : "CLOSED";
}

export function mrMergeable(node: {
  conflicts: boolean;
  detailedMergeStatus?: string | null;
}): "CONFLICTING" | "MERGEABLE" | "UNKNOWN" {
  if (node.conflicts) {
    return "CONFLICTING";
  }

  return node.detailedMergeStatus?.toUpperCase() === "MERGEABLE"
    ? "MERGEABLE"
    : "UNKNOWN";
}
