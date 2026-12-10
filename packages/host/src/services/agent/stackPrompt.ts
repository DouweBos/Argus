import type { SessionStack } from "../session/stackRecognize";
import { readSessionStack } from "../session/stackDetect";

const HEALTH: Record<string, string> = {
  needs_restack: "needs a restack onto its parent",
  parent_merged: "its parent merged: rebase onto the trunk",
};

/** The agent's view of its session's stack, so it switches layers here instead of asking for sessions. */
export function buildStackSection(stack: SessionStack | null): string | null {
  if (!stack) {
    return null;
  }
  const rows = stack.layers.map((l) => {
    const notes = [
      l.is_current ? "checked out" : null,
      l.pull_request
        ? `PR #${l.pull_request.number} ${l.pull_request.state}`
        : null,
      ...l.health.map((h) => HEALTH[h]),
    ].filter(Boolean);

    return `${"  ".repeat(l.depth)}- \`${l.branch}\` (${l.commit_count} commit${l.commit_count === 1 ? "" : "s"}${notes.length ? `; ${notes.join("; ")}` : ""})`;
  });

  return [
    "## Branch stack",
    "",
    `This session's branch is one layer of a stack on \`${stack.trunk}\`, bottom first:`,
    "",
    ...rows,
    "",
    "This session holds the whole stack. Switch layers with `git checkout <layer>` and start a new one with `git checkout -b` on top; don't create sessions for its layers. When two agents need different layers checked out at once, give the second its own checkout with `git worktree add`: Argus lists it under this session. After changing a lower layer, rebase the layers above onto it. `session_stack` and `session_diff` (scope `stack` / `layer`) show the layers.",
  ].join("\n");
}

/** The stack section for a session, giving up rather than holding a spawn up. */
export async function stackSectionFor(
  sessionId: string,
): Promise<string | null> {
  const stack = await Promise.race([
    readSessionStack(sessionId).catch(() => null),
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 2_000).unref?.(),
    ),
  ]);

  return buildStackSection(stack);
}
