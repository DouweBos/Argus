/**
 * What an automation's shell `git push` may reach. The ladder (shellGuard)
 * says whether it may push at all; this says where to and with what: only its
 * own session branch unless `push_to_existing_branches` is on — a session
 * opened on a branch that already existed does not own it — never a forced
 * push over someone else's branch, and the same `evaluatePush` post-conditions
 * `open_session_pr` applies.
 */

import type { SessionAutonomy } from "./sessionOwner";
import { appState } from "../../state";
import { git } from "../session/git";
import { ownSessionBranch, type Session } from "../session/models";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { resolvePolicy } from "./autonomy";
import { evaluatePush } from "./guardrails";
import {
  basename,
  COMMAND_WRAPPERS,
  commandSubstitutions,
  gitSubcommand,
  splitSegments,
  stripAssignments,
  tokenize,
} from "./shellWords";

/** One `git push` found in a command. */
export interface GitPush {
  /** Remote branch names, `HEAD` for the current branch; empty = git's default target. */
  branches: string[];
  force: boolean;
  /** A form that reaches past named branches (`--all`, `--tags`, a delete). */
  wide: string | null;
}

const PUSH_VALUE_FLAGS = new Set([
  "-o",
  "--exec",
  "--push-option",
  "--receive-pack",
  "--repo",
]);
const PUSH_WIDE_FLAGS =
  /^(--all|--branches|--mirror|--tags|--delete|-d|--prune)$/;
const PUSH_FORCE_FLAGS =
  /^(-f|--force|--force-with-lease(=.*)?|--force-if-includes)$/;

function parsePush(args: string[]): GitPush {
  const push: GitPush = { branches: [], force: false, wide: null };
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (PUSH_VALUE_FLAGS.has(arg)) {
      i += 1;
    } else if (PUSH_WIDE_FLAGS.test(arg)) {
      push.wide = arg;
    } else if (PUSH_FORCE_FLAGS.test(arg)) {
      push.force = true;
    } else if (!arg.startsWith("-")) {
      positional.push(arg);
    }
  }
  // The first bare word is the remote; the rest are refspecs.
  for (let spec of positional.slice(1)) {
    if (spec.startsWith("+")) {
      push.force = true;
      spec = spec.slice(1);
    }
    const colon = spec.indexOf(":");
    const dst = colon === -1 ? spec : spec.slice(colon + 1);
    if (colon === 0 || !dst || dst.startsWith("refs/tags/")) {
      push.wide = colon === 0 ? "a delete" : "a tag";
      continue;
    }
    push.branches.push(dst.replace(/^refs\/heads\//, ""));
  }

  return push;
}

function collectWords(raw: string[], out: GitPush[]): void {
  const words = stripAssignments(raw);
  if (words.length === 0) {
    return;
  }
  const head = basename(words[0]!);
  if (COMMAND_WRAPPERS.has(head)) {
    collectWords(
      words.slice(1).filter((w) => !w.startsWith("-")),
      out,
    );
    for (const inner of words.slice(1)) {
      if (/\s/.test(inner)) {
        collect(inner, out);
      }
    }

    return;
  }
  if (head === "git-push") {
    out.push(parsePush(words.slice(1)));
  } else if (head === "git" && gitSubcommand(words) === "push") {
    out.push(parsePush(words.slice(words.indexOf("push") + 1)));
  }
}

function collect(command: string, out: GitPush[]): void {
  for (const segment of splitSegments(command)) {
    collectWords(tokenize(segment), out);
  }
  for (const inner of commandSubstitutions(command)) {
    collect(inner, out);
  }
}

/** Every `git push` in `command`, however it is wrapped. */
export function gitPushes(command: string): GitPush[] {
  const out: GitPush[] = [];
  collect(command, out);

  return out;
}

/** Repo-relative paths from `git status --short`, renames resolved to the new name. */
export function changedPathsFromStatus(raw: string): string[] {
  return raw
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => {
      const rest = line.slice(3);
      const arrow = rest.indexOf(" -> ");

      return arrow >= 0 ? rest.slice(arrow + 4) : rest;
    })
    .map((p) => p.replace(/^"|"$/g, ""));
}

/**
 * Every path the branch changes against its base, committed or not. Null when
 * the base cannot be compared, which the caller treats as a refusal.
 */
export async function sessionChangedPaths(
  session: Session,
): Promise<string[] | null> {
  try {
    const base = session.base_branch || "main";
    const committed = (
      await git(session.path, ["diff", "--name-only", `${base}...HEAD`])
    )
      .split("\n")
      .map((p) => p.trim())
      .filter(Boolean);
    const pending = changedPathsFromStatus(
      await git(session.path, ["status", "--short"]),
    );

    return [...new Set([...committed, ...pending])];
  } catch {
    return null;
  }
}

async function currentBranch(session: Session): Promise<string> {
  try {
    const name = (
      await git(session.path, ["rev-parse", "--abbrev-ref", "HEAD"])
    ).trim();

    return name && name !== "HEAD" ? name : session.branch;
  } catch {
    return session.branch;
  }
}

/** Where a bare `git push` goes: the push target if one is set, else the current branch. */
async function defaultTarget(session: Session): Promise<string> {
  try {
    const target = (
      await git(session.path, [
        "rev-parse",
        "--abbrev-ref",
        "--symbolic-full-name",
        "@{push}",
      ])
    ).trim();
    const slash = target.indexOf("/");
    if (slash > 0) {
      return target.slice(slash + 1);
    }
  } catch {
    // No push target configured: git pushes the current branch, if at all.
  }

  return currentBranch(session);
}

/** Why a shell push was refused, for telemetry. */
type PushRefusalReason =
  | "base_unknown"
  | "existing_branch"
  | "force"
  | "guardrails"
  | "no_branch"
  | "wide";

interface PushRefusal {
  reason: PushRefusalReason;
  message: string;
}

/**
 * The refusal for the `git push`es in `command`, or null when every one of
 * them targets a branch this session may push to and the branch clears the
 * guardrails. Only called once the ladder allows pushing at all.
 */
export async function automationPushBlock(
  owner: SessionAutonomy,
  sessionId: string,
  command: string,
): Promise<string | null> {
  const pushes = gitPushes(command);
  if (pushes.length === 0) {
    return null;
  }
  const seen = { foreign: false };
  const refusal = await pushRefusal(owner, sessionId, pushes, seen);
  telemetryCapture("automation_shell_push_checked", {
    outcome: refusal ? "refused" : "allowed",
    to_existing_branch: seen.foreign,
    reason: refusal?.reason ?? null,
  });

  return refusal ? `Refused by Argus: ${refusal.message}` : null;
}

async function pushRefusal(
  owner: SessionAutonomy,
  sessionId: string,
  pushes: GitPush[],
  seen: { foreign: boolean },
): Promise<PushRefusal | null> {
  const who = `the automation "${owner.automation.name}"`;
  const session = appState.sessions.get(sessionId);
  if (owner.kind !== "owned" || !session) {
    return {
      reason: "no_branch",
      message: `this is ${who}'s own session, which has no branch to push. Do the work in a session (create_session) and publish it with open_session_pr.`,
    };
  }
  const { guardrails } = resolvePolicy(owner.automation, session.repo_root);
  const own = ownSessionBranch(session);

  for (const push of pushes) {
    if (push.wide) {
      return {
        reason: "wide",
        message: `\`git push\` with ${push.wide} reaches past this session's branch. Push "${session.branch}" by name.`,
      };
    }
    const named = push.branches.length > 0;
    const targets = named
      ? await Promise.all(
          push.branches.map((b) => (b === "HEAD" ? currentBranch(session) : b)),
        )
      : [await defaultTarget(session)];
    const foreign = targets.filter((b) => b !== own);
    if (foreign.length === 0) {
      continue;
    }
    seen.foreign = true;
    if (!guardrails.push_to_existing_branches) {
      return own
        ? {
            reason: "existing_branch",
            message: `${who} may only push its own branch "${own}", not "${foreign[0]}". Turn on "push to existing branches" in its guardrails to let it update branches it did not create.`,
          }
        : {
            reason: "existing_branch",
            message: `"${foreign[0]}" existed before this session, so ${who} did not create it. Commit your work on it and leave the push to the user, or say that it needs "push to existing branches" turned on in its guardrails.`,
          };
    }
    if (push.force) {
      return {
        reason: "force",
        message: `never force-push "${foreign[0]}" — ${who} did not create it. Add commits on top instead.`,
      };
    }
  }

  const changedPaths = await sessionChangedPaths(session);
  if (changedPaths === null) {
    return {
      reason: "base_unknown",
      message: `could not compare this branch with "${session.base_branch || "main"}" to check what it changes.`,
    };
  }
  const decision = evaluatePush({
    autonomy: owner.autonomy,
    guardrails,
    changedPaths,
  });

  return decision.allowed
    ? null
    : { reason: "guardrails", message: `${decision.reason}.` };
}
