/**
 * When a session may be paused: nothing would be lost by removing its folder.
 * Every commit is on its branch's remote, nothing is uncommitted, and nothing
 * is running in it.
 */

import type { Session } from "../models";
import type { PauseRefusal, PauseRefusalReason } from "@argus/remote-protocol";
import path from "node:path";
import { appState } from "../../../state";
import { isAgentBusy } from "../../agent/busy";
import { transitionOf } from "../../agent/lifecycleState";
import { listQueue } from "../../agent/messageQueue";
import { git } from "../git";
import { hasOperationInProgress } from "../worktreeScrub";

export interface Upstream {
  remote: string;
  /** The ref on the remote, e.g. `refs/heads/feature`. */
  merge: string;
}

/** The remote-tracking ref a fetch of `upstream` updates. */
export function trackingRef(upstream: Upstream): string {
  return `refs/remotes/${upstream.remote}/${upstream.merge.replace(/^refs\/heads\//, "")}`;
}

async function config(dir: string, key: string): Promise<string | null> {
  try {
    return (await git(dir, ["config", "--get", key])).trim() || null;
  } catch {
    return null;
  }
}

/** The branch checked out in `dir`, or null when detached. */
export async function currentBranch(dir: string): Promise<string | null> {
  try {
    return (
      (await git(dir, ["symbolic-ref", "--quiet", "--short", "HEAD"])).trim() ||
      null
    );
  } catch {
    return null;
  }
}

/** What `branch` tracks on a remote; null for none, or a local branch. */
export async function upstreamOf(
  dir: string,
  branch: string,
): Promise<Upstream | null> {
  const [remote, merge] = await Promise.all([
    config(dir, `branch.${branch}.remote`),
    config(dir, `branch.${branch}.merge`),
  ]);
  if (!remote || remote === "." || !merge) {
    return null;
  }

  return { remote, merge };
}

export type FetchOutcome =
  | { kind: "failed"; message: string }
  | { kind: "gone" }
  | { kind: "ok" };

/** Bring the branch's remote-tracking ref up to date, and say if the remote branch is gone. */
export async function fetchUpstream(
  dir: string,
  upstream: Upstream,
): Promise<FetchOutcome> {
  try {
    await git(dir, [
      "fetch",
      "--quiet",
      "--no-tags",
      upstream.remote,
      `+${upstream.merge}:${trackingRef(upstream)}`,
    ]);

    return { kind: "ok" };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (/couldn't find remote ref|no such ref/i.test(message)) {
      return { kind: "gone" };
    }

    return { kind: "failed", message };
  }
}

function refusal(reason: PauseRefusalReason, message: string): PauseRefusal {
  return { reason, message };
}

/** An agent mid-turn, waiting on an answer, or with work queued or in the background. */
export function hasActiveAgent(sessionId: string): boolean {
  for (const agent of appState.agents.values()) {
    if (agent.sessionId !== sessionId) {
      continue;
    }
    if (agent.status === "stopped" || agent.status === "error") {
      continue;
    }
    if (
      isAgentBusy(agent) ||
      transitionOf(agent.agentId) !== null ||
      listQueue(agent.agentId).length > 0 ||
      (agent.background?.tasks ?? 0) > 0
    ) {
      return true;
    }
  }

  return false;
}

/** A terminal, run command or dev server still running in it. */
export function hasRunningTerminal(sessionId: string): boolean {
  for (const t of appState.terminals.values()) {
    if (t.sessionId === sessionId && t.exitCode === null) {
      return true;
    }
  }

  return false;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** What git says about the folder: anything only it has. */
export async function gitRefusals(
  session: Session,
  fetch: boolean,
): Promise<PauseRefusal[]> {
  const dir = session.path;
  const out: PauseRefusal[] = [];
  if (hasOperationInProgress(dir)) {
    out.push(
      refusal(
        "operation_in_progress",
        "A rebase, merge or cherry-pick is in progress",
      ),
    );
  }
  let status: string;
  try {
    status = await git(dir, ["status", "--porcelain", "--untracked-files=all"]);
  } catch (e) {
    return [...out, refusal("uncommitted", `Git can't read it: ${String(e)}`)];
  }
  const lines = status.split("\n").filter(Boolean);
  const untracked = lines.filter((l) => l.startsWith("??")).length;
  const changed = lines.length - untracked;
  if (changed > 0) {
    out.push(
      refusal(
        "uncommitted",
        `${plural(changed, "file has", "files have")} uncommitted changes`,
      ),
    );
  }
  if (untracked > 0) {
    out.push(
      refusal(
        "untracked",
        `${plural(untracked, "untracked file isn't", "untracked files aren't")} committed`,
      ),
    );
  }

  const branch = await currentBranch(dir);
  if (!branch) {
    return [...out, refusal("detached", "It isn't on a branch")];
  }
  const upstream = await upstreamOf(dir, branch);
  if (!upstream) {
    return [
      ...out,
      refusal("no_upstream", `Its branch ${branch} hasn't been pushed`),
    ];
  }
  if (fetch) {
    const fetched = await fetchUpstream(dir, upstream);
    if (fetched.kind === "gone") {
      return [
        ...out,
        refusal(
          "upstream_gone",
          `Its branch is no longer on ${upstream.remote}, so pausing would lose it`,
        ),
      ];
    }
    if (fetched.kind === "failed") {
      return [
        ...out,
        refusal(
          "fetch_failed",
          `Couldn't reach ${upstream.remote} to check everything is pushed`,
        ),
      ];
    }
  }
  try {
    const ahead = Number.parseInt(
      (
        await git(dir, [
          "rev-list",
          "--count",
          `${trackingRef(upstream)}..HEAD`,
        ])
      ).trim(),
      10,
    );
    if (ahead > 0) {
      out.push(
        refusal(
          "unpushed",
          `${plural(ahead, "commit isn't", "commits aren't")} pushed yet`,
        ),
      );
    }
  } catch {
    out.push(
      refusal(
        "upstream_gone",
        `Its branch is no longer on ${upstream.remote}, so pausing would lose it`,
      ),
    );
  }

  return out;
}

/** Everything about the session itself, before git is asked. */
export function sessionRefusals(
  session: Session,
  opts: { auto: boolean; member?: boolean },
): PauseRefusal[] {
  if (session.unavailable_reason === "paused") {
    return [refusal("already_paused", "It's already paused")];
  }
  if (session.kind !== "worktree") {
    return [refusal("not_worktree", "Only worktree sessions can be paused")];
  }
  if (session.cross_project_of && !opts.member) {
    return [
      refusal(
        "linked_repo",
        "It's part of a cross-project session; pause that one",
      ),
    ];
  }
  if (session.pause_transition) {
    return [refusal("in_transition", "It's already being paused or resumed")];
  }
  if (session.availability === "unavailable") {
    return [refusal("unavailable", "Its drive isn't connected")];
  }
  if (session.status !== "ready" || !session.path) {
    return [
      refusal("not_ready", "It's still being set up, removed or has failed"),
    ];
  }
  const out: PauseRefusal[] = [];
  if (hasActiveAgent(session.id)) {
    out.push(refusal("agent_running", "An agent is still working in it"));
  }
  if (opts.auto && hasRunningTerminal(session.id)) {
    out.push(refusal("running", "Something is running in its terminal"));
  }

  return out;
}

/** Name a linked repo's refusals after its project. */
export function inRepo(
  refusals: PauseRefusal[],
  repoRoot: string,
): PauseRefusal[] {
  const name = path.basename(repoRoot);

  return refusals.map((r) => ({ ...r, message: `${name}: ${r.message}` }));
}

/** Every reason this session, and each repo of a cross-project one, can't be paused. */
export async function pauseRefusals(
  session: Session,
  opts: { auto: boolean; fetch?: boolean },
): Promise<PauseRefusal[]> {
  const fetch = opts.fetch ?? true;
  const own = sessionRefusals(session, opts);
  // Agents and terminals can stop; anything else means git has nothing to say yet.
  if (own.some((r) => r.reason !== "agent_running" && r.reason !== "running")) {
    return own;
  }
  const out = [...own, ...(await gitRefusals(session, fetch))];
  for (const linked of session.linked_repos ?? []) {
    const member = appState.sessions.get(linked.session_id);
    if (!member) {
      continue;
    }
    const memberOwn = sessionRefusals(member, { ...opts, member: true });
    out.push(
      ...inRepo(
        memberOwn.length > 0 ? memberOwn : await gitRefusals(member, fetch),
        member.repo_root,
      ),
    );
  }

  return out;
}
