/**
 * The branch stack each session's checkout belongs to, read from git and the
 * code host. Derived, never persisted: recognized once per repo whenever its
 * refs or PRs move, then assembled per session from the branch it has out.
 */

import type { Session } from "./models";
import type {
  BranchPullRequest,
  Resolution,
  SessionStack,
  StackInput,
} from "./stackRecognize";
import fs from "node:fs";
import path from "node:path";
import { addHostEventSink, emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { appState } from "../../state";
import {
  branchPullRequest,
  branchPullRequestsVersion,
  setSessionStackPullRequest,
  setStackPullRequestBranches,
} from "../github/sessionPullRequests";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { loadArgusConfig } from "./argusConfig";
import { readDefaultBranch } from "./defaultBranch";
import { git } from "./git";
import {
  assembleStack,
  parseStackGraph,
  resolveBranches,
  STACK_COMMIT_LIMIT,
} from "./stackRecognize";

export type { SessionStack, StackLayer } from "./stackRecognize";

interface RepoRecognition {
  input: StackInput;
  resolutions: Map<string, Resolution>;
}

const repos = new Map<string, Promise<RepoRecognition | null>>();
const repoKeys = new Map<string, string>();
const stacks = new Map<string, SessionStack | null>();

function stackable(session: Session | undefined): session is Session {
  return (
    !!session &&
    (session.kind === "worktree" || session.kind === "project_root") &&
    session.availability !== "unavailable" &&
    session.status !== "deleting" &&
    !!session.branch &&
    session.branch !== "HEAD"
  );
}

function trunkOf(session: Session): string | null {
  return readDefaultBranch(session.repo_root) ?? session.base_branch ?? null;
}

interface BranchReflog {
  /** Commits the branch pointed at before; creation entries are its base, not its tip. */
  formerTips: Set<string>;
  /** The branch it was created from, when the reflog names one. */
  createdFrom: string | null;
  /** Only creation entries: no commits of its own yet. */
  unmoved: boolean;
}

function readBranchReflog(commonDir: string, branch: string): BranchReflog {
  const out: BranchReflog = {
    formerTips: new Set(),
    createdFrom: null,
    unmoved: false,
  };
  let log: string;
  try {
    log = fs.readFileSync(
      path.join(commonDir, "logs", "refs", "heads", branch),
      "utf8",
    );
  } catch {
    // No reflog: a fresh clone, or reflogs turned off.
    return out;
  }
  let created = false;
  let moved = false;
  for (const line of log.split("\n")) {
    const [head, message = ""] = line.split("\t");
    const sha = head?.split(" ")[1];
    if (!sha) {
      continue;
    }
    if (message.startsWith("branch: Created from ")) {
      created = true;
      const from = message.slice("branch: Created from ".length).trim();
      out.createdFrom = from.replace(/^refs\/heads\//, "");
    } else {
      moved = true;
      out.formerTips.add(sha);
    }
  }
  out.unmoved = created && !moved;

  return out;
}

async function readRefs(cwd: string, trunk: string): Promise<string> {
  return git(cwd, [
    "for-each-ref",
    "--format=%(refname) %(objectname)",
    "refs/heads",
    `refs/remotes/origin/${trunk}`,
  ]);
}

async function recognizeRepo(
  cwd: string,
  repoRoot: string,
  trunk: string,
  refs: string,
): Promise<RepoRecognition | null> {
  const tips = new Map<string, string>();
  let hasOriginTrunk = false;
  for (const line of refs.split("\n")) {
    const [ref, sha] = line.split(" ");
    if (ref?.startsWith("refs/heads/") && sha) {
      tips.set(ref.slice("refs/heads/".length), sha);
    } else if (ref === `refs/remotes/origin/${trunk}`) {
      hasOriginTrunk = true;
    }
  }
  const excluded = [
    tips.has(trunk) ? `^refs/heads/${trunk}` : null,
    hasOriginTrunk ? `^refs/remotes/origin/${trunk}` : null,
  ].filter((r): r is string => r !== null);
  const branches = [...tips.keys()].filter((b) => b !== trunk);
  if (excluded.length === 0 || branches.length === 0) {
    return null;
  }
  const graph = parseStackGraph(
    await git(cwd, [
      "rev-list",
      "--parents",
      "--topo-order",
      `--max-count=${STACK_COMMIT_LIMIT + 1}`,
      ...branches.map((b) => `refs/heads/${b}`),
      ...excluded,
    ]),
  );
  if (graph.order.length > STACK_COMMIT_LIMIT) {
    return null;
  }
  const commonDir = path.resolve(
    cwd,
    (await git(cwd, ["rev-parse", "--git-common-dir"])).trim(),
  );
  const inGraph = new Set(graph.order);
  const candidates = branches.filter((b) => inGraph.has(tips.get(b)!));
  const reflogs = new Map(
    candidates.map((b) => [b, readBranchReflog(commonDir, b)]),
  );
  const formerTips = new Map([...reflogs].map(([b, r]) => [b, r.formerTips]));
  const createdFrom = new Map(
    [...reflogs]
      .filter(([, r]) => r.createdFrom && r.createdFrom !== "HEAD")
      .map(([b, r]) => [b, r.createdFrom!]),
  );
  const unmoved = new Set(
    [...reflogs].filter(([, r]) => r.unmoved).map(([b]) => b),
  );
  const pullRequests = new Map<string, BranchPullRequest>();
  for (const b of candidates) {
    const pr = branchPullRequest(repoRoot, b);
    if (pr) {
      pullRequests.set(b, pr);
    }
  }
  const input: StackInput = {
    trunk,
    tips,
    graph,
    formerTips,
    createdFrom,
    unmoved,
    pullRequests,
  };

  return { input, resolutions: resolveBranches(input) };
}

/** The repo's recognition, reused while its refs and PRs stay put. */
async function repoRecognition(
  session: Session,
  trunk: string,
): Promise<RepoRecognition | null> {
  const refs = await readRefs(session.path, trunk);
  const key = `${trunk}\n${branchPullRequestsVersion(session.repo_root)}\n${refs}`;
  const cached = repos.get(session.repo_root);
  if (cached && repoKeys.get(session.repo_root) === key) {
    return cached;
  }
  const next = recognizeRepo(session.path, session.repo_root, trunk, refs);
  repos.set(session.repo_root, next);
  repoKeys.set(session.repo_root, key);
  next.catch(() => {
    repos.delete(session.repo_root);
    repoKeys.delete(session.repo_root);
  });

  return next;
}

/** The stack `session`'s branch is a layer of, from git; null when it stands alone. */
async function recognizeStackOf(
  session: Session | undefined,
): Promise<SessionStack | null> {
  if (!stackable(session)) {
    return null;
  }
  const trunk = trunkOf(session);
  if (!trunk || session.branch === trunk) {
    return null;
  }
  const recognition = await repoRecognition(session, trunk);

  return recognition
    ? assembleStack(recognition.resolutions, recognition.input, session.branch)
    : null;
}

/** The stack the session's branch is a layer of; null when it stands alone. */
export async function readSessionStack(
  sessionId: string,
): Promise<SessionStack | null> {
  const session = appState.sessions.get(sessionId);
  const stack = await recognizeStackOf(session);
  if (session) {
    remember(session, stack);
  }

  return stack;
}

/** The last stack read for the session, without touching git. */
export function cachedSessionStack(sessionId: string): SessionStack | null {
  return stacks.get(sessionId) ?? null;
}

/** Layers in the session's stack, 0 when it has none; for listings. */
export function sessionStackLayerCount(sessionId: string): number {
  return cachedSessionStack(sessionId)?.layers.length ?? 0;
}

/**
 * The session to list a worktree made outside Argus under: the one holding
 * the stack its branch sits in, when an agent checked a layer out (or started
 * one on top) alongside it to work on two at once. Resolved before the
 * worktree is listed at all, so it never shows on its own first.
 */
export async function adoptedStackHolder(
  session: Session,
): Promise<string | null> {
  try {
    if (loadArgusConfig(session.repo_root).one_session_per_stack === false) {
      return null;
    }
  } catch {
    // An unreadable config keeps the default.
  }
  let stack: SessionStack | null;
  try {
    stack = await recognizeStackOf(session);
  } catch (err) {
    warn("Stack detection failed for an adopted worktree:", err);

    return null;
  }
  if (!stack) {
    return null;
  }
  const layers = new Set(stack.layers.map((l) => l.branch));
  const holder = [...appState.sessions.values()].find(
    (s) =>
      s.id !== session.id &&
      s.repo_root === session.repo_root &&
      s.kind === "worktree" &&
      s.status === "ready" &&
      !s.spawned_by_session_id &&
      layers.has(s.branch),
  );
  if (!holder) {
    return null;
  }
  telemetryCapture("session_stack_worktree_linked");

  return holder.id;
}

function signature(stack: SessionStack | null): string {
  return JSON.stringify(stack);
}

function remember(session: Session, stack: SessionStack | null): void {
  const prev = stacks.get(session.id);
  stacks.set(session.id, stack);
  setStackPullRequestBranches(
    session.repo_root,
    [...stacks.entries()]
      .filter(
        ([id]) => appState.sessions.get(id)?.repo_root === session.repo_root,
      )
      .flatMap(([, s]) => s?.layers.map((l) => l.branch) ?? []),
  );
  setSessionStackPullRequest(
    session,
    stack?.layers.find(
      (l) =>
        !l.is_current &&
        (l.pull_request?.state === "open" || l.pull_request?.state === "draft"),
    )?.pull_request ?? null,
  );
  if (prev === undefined && stack === null) {
    return;
  }
  if (signature(prev ?? null) === signature(stack)) {
    return;
  }
  emitHostEvent(`session:stack-changed:${session.id}`, stack);
  if ((prev?.layers.length ?? 0) !== (stack?.layers.length ?? 0)) {
    emitHostEvent("session:updated", {
      id: session.id,
      repo_root: session.repo_root,
      stack_layers: stack?.layers.length ?? 0,
    });
  }
}

/**
 * The ready worktree session whose stack holds `branch`, with the layer's
 * 1-based position; null when no session's stack does.
 */
export async function sessionHoldingStackBranch(
  repoRoot: string,
  branch: string,
): Promise<{ session: Session; layer: number } | null> {
  for (const session of appState.sessions.values()) {
    if (
      session.repo_root !== repoRoot ||
      session.kind !== "worktree" ||
      session.status !== "ready"
    ) {
      continue;
    }
    const stack = await readSessionStack(session.id).catch(() => null);
    const index = stack?.layers.findIndex((l) => l.branch === branch) ?? -1;
    if (stack && index >= 0) {
      return { session, layer: index + 1 };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Keeping stacks fresh
// ---------------------------------------------------------------------------

const DEBOUNCE_MS = 750;
const due = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let removeSink: (() => void) | null = null;

function schedule(sessionIds: Iterable<string>): void {
  for (const id of sessionIds) {
    due.add(id);
  }
  if (timer) {
    return;
  }
  timer = setTimeout(() => {
    timer = null;
    const ids = [...due];
    due.clear();
    (async () => {
      for (const id of ids) {
        await readSessionStack(id).catch((e) =>
          warn("Stack detection failed:", e),
        );
      }
    })().catch(() => undefined);
  }, DEBOUNCE_MS);
  timer.unref?.();
}

function sessionsIn(repoRoot: string): string[] {
  return [...appState.sessions.values()]
    .filter((s) => s.repo_root === repoRoot)
    .map((s) => s.id);
}

/** Refs moving in one worktree move them for every session of the repo. */
function scheduleRepoOf(sessionId: string): void {
  const root = appState.sessions.get(sessionId)?.repo_root;
  schedule(root ? sessionsIn(root) : [sessionId]);
}

function onHostEvent(channel: string, args: unknown[]): void {
  const payload = args[0] as
    | string
    | {
        sessionId?: unknown;
        id?: unknown;
        repo_root?: unknown;
        branch?: unknown;
      }
    | undefined;
  if (channel === "session:deleted" && typeof payload === "string") {
    stacks.delete(payload);

    return;
  }
  if (!payload || typeof payload !== "object") {
    return;
  }
  if (
    channel === "git_status_changed" &&
    typeof payload.sessionId === "string"
  ) {
    scheduleRepoOf(payload.sessionId);
  } else if (
    channel === "session:branch-prs-refreshed" &&
    typeof payload.repo_root === "string"
  ) {
    schedule(sessionsIn(payload.repo_root));
  } else if (
    (channel === "session:created" ||
      (channel === "session:updated" && typeof payload.branch === "string")) &&
    typeof payload.id === "string"
  ) {
    scheduleRepoOf(payload.id);
  }
}

export function startSessionStacks(): void {
  if (removeSink) {
    return;
  }
  removeSink = addHostEventSink(onHostEvent);
  // Projects restore before this runs; give their listings a moment.
  const initial = setTimeout(() => schedule(appState.sessions.keys()), 3_000);
  initial.unref?.();
}

export function stopSessionStacks(): void {
  removeSink?.();
  removeSink = null;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  due.clear();
}

/** Test-only. */
export function resetSessionStacks(): void {
  stopSessionStacks();
  repos.clear();
  repoKeys.clear();
  stacks.clear();
}
