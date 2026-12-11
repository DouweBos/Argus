import { z } from "zod";
import { AgentInfo } from "./agents";
import { DesignRef, LinkedIssue } from "./integrations";
import { ProjectColor, ProjectFolderIcon } from "./projectLook";

/**
 * What a session is backed by: a git worktree, the repo root itself, or — for
 * an automation run, a scratch pad or the Argus assistant — a neutral
 * directory that is not a checkout at all.
 */
export const SessionKind = z.enum([
  "assistant",
  "automation_host",
  "project_root",
  "scratch_pad",
  "worktree",
]);
export type SessionKind = z.infer<typeof SessionKind>;

/** Where a new agent started from a project's home works: its checkout, or a new worktree. */
export const NewAgentWorkspace = z.enum(["current", "worktree"]);
export type NewAgentWorkspace = z.infer<typeof NewAgentWorkspace>;

/** Lifecycle state of a session. */
export const SessionStatus = z.union([
  z.enum(["deleting", "initializing", "ready"]),
  z.object({ error: z.string() }),
]);
export type SessionStatus = z.infer<typeof SessionStatus>;

/** Where a session's pull request stands on GitHub. */
export const SessionPullRequestState = z.enum([
  "closed",
  "draft",
  "merged",
  "open",
]);
export type SessionPullRequestState = z.infer<typeof SessionPullRequestState>;

/** The newest GitHub pull request whose head is the session's branch. */
export const SessionPullRequest = z.object({
  number: z.number(),
  state: SessionPullRequestState,
  url: z.string(),
});
export type SessionPullRequest = z.infer<typeof SessionPullRequest>;

/**
 * One slot of a compare run: the same prompt started on several runners or
 * models at once, one session each, grouped under `id`.
 */
export const SessionCompareGroup = z.object({
  id: z.string(),
  /** 0-based position, so the slots keep the order they were picked in. */
  slot: z.number().int().nonnegative(),
  runner_id: z.string().nullable(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
});
export type SessionCompareGroup = z.infer<typeof SessionCompareGroup>;

/**
 * Another repository a cross-project session spans: a worktree of it on the
 * session's branch name, held by a session of its own (`session_id`).
 */
export const SessionLinkedRepo = z.object({
  session_id: z.string(),
  repo_root: z.string(),
  worktree_path: z.string(),
  branch: z.string(),
  base_branch: z.string().nullish(),
});
export type SessionLinkedRepo = z.infer<typeof SessionLinkedRepo>;

export const SessionUnavailableReason = z.enum(["paused", "volume_missing"]);
export type SessionUnavailableReason = z.infer<typeof SessionUnavailableReason>;

export const SessionPauseTransition = z.enum(["pausing", "resuming"]);
export type SessionPauseTransition = z.infer<typeof SessionPauseTransition>;

/** Why a session can't be paused right now. */
export const PauseRefusalReason = z.enum([
  "agent_running",
  "already_paused",
  "detached",
  "fetch_failed",
  "in_transition",
  "linked_repo",
  "no_upstream",
  "not_ready",
  "not_worktree",
  "operation_in_progress",
  "running",
  "uncommitted",
  "unavailable",
  "unpushed",
  "untracked",
  "upstream_gone",
]);
export type PauseRefusalReason = z.infer<typeof PauseRefusalReason>;

export const PauseRefusal = z.object({
  reason: PauseRefusalReason,
  /** Readable, e.g. "2 commits aren't pushed yet". */
  message: z.string(),
});
export type PauseRefusal = z.infer<typeof PauseRefusal>;

/** Whether a pause started, and if not, every reason it can't. */
export const PauseSessionResult = z.object({
  accepted: z.boolean(),
  refusals: z.array(PauseRefusal),
});
export type PauseSessionResult = z.infer<typeof PauseSessionResult>;

/** A single session backed by a git worktree or the repo root. */
export const Session = z.object({
  /**
   * Whether the session's files are reachable right now. Orthogonal to
   * `status`: a session can be mid-setup *and* on a drive that just got
   * unplugged, and it has to come back as whatever it was. Absent means
   * available, so anything that predates this field reads correctly.
   */
  availability: z.enum(["available", "unavailable"]).optional(),
  /** The branch this session was created from (e.g. "main"). */
  base_branch: z.string().nullish(),
  /** The session this one is stacked on; its branch is `base_branch`. */
  parent_session_id: z.string().nullish(),
  /** The session whose agent made this worktree for a subagent; it is listed under it and goes with it. */
  spawned_by_session_id: z.string().nullish(),
  /** The feature branch checked out in this worktree. */
  branch: z.string(),
  /**
   * Claude account this session's agents and terminals authenticate as. `null`
   * follows the app-wide active account. Lets two sessions run in parallel on
   * different accounts.
   */
  claude_account_id: z.string().nullish(),
  /** Set while the session is one slot of a compare run. */
  compare_group: SessionCompareGroup.nullish(),
  /**
   * The other repositories a cross-project session spans, besides
   * `repo_root`. Absent on a single-repo session.
   */
  linked_repos: z.array(SessionLinkedRepo).optional(),
  /** Set on a linked repo's session: the cross-project session it belongs to. */
  cross_project_of: z.string().optional(),
  /** The branch it was created on, which existed before it (a pull request's, say): not the session's own to rewrite. */
  existing_branch: z.string().optional(),
  /** The project won't push this session's branch: it's the protected default branch. */
  push_locked: z.boolean().optional(),
  /** The session's base is protected, so it lands through a pull request, not a merge. */
  merge_locked: z.boolean().optional(),
  /** On a project root: where an agent started from its home works by default. */
  new_agent_workspace: NewAgentWorkspace.optional(),
  /** Optional human-readable description for the UI. */
  description: z.string(),
  /** Original display name as entered by the user. Shown in the UI when present. */
  display_name: z.string().nullish(),
  /** Sequential index assigned at creation time. Only set for non-root sessions. */
  env_index: z.number().nullish(),
  /** Stable UUID used as the key in `appState.sessions`. */
  id: z.string(),
  kind: SessionKind,
  /** Figma frames the session's work should match. */
  design_refs: z.array(DesignRef).nullish(),
  /**
   * A worktree made outside Argus and adopted from disk: the project's setup
   * never ran in it. Cleared once setup runs or the user marks it ready.
   */
  setup_pending: z.boolean().optional(),
  /** The tracker issue the session was started from. */
  linked_issue: LinkedIssue.nullish(),
  /**
   * Default model id (runner-specific shape) for agents spawned in this
   * session. `null` lets the cascade fall through to the project default,
   * app default, then runner default.
   */
  model: z.string().nullish(),
  /** Absolute path to the worktree root on disk. */
  path: z.string(),
  /**
   * The branch's pull request on GitHub. Null when it has none or the lookup
   * isn't possible (no `gh`, signed out, not a GitHub remote).
   */
  pull_request: SessionPullRequest.nullish(),
  /** An agent is woken when this PR's checks fail or pass, it conflicts, or someone comments. */
  pull_request_watched: z.boolean().optional(),
  /** Layers in the branch stack its checkout belongs to; 0 or absent when none. */
  stack_layers: z.number().int().optional(),
  /** Absolute path to the repository root this session belongs to. */
  repo_root: z.string(),
  /**
   * Default LLM runner for agents spawned in this session (e.g.
   * `"claude-code"`). Legacy sessions without it read as `"claude-code"`.
   */
  runner_id: z.string().nullish(),
  /**
   * Transient terminal id for the setup pipeline's PTY, only present on the
   * `create_session` response so a Setup tab can attach synchronously.
   */
  setup_terminal_id: z.string().nullish(),
  status: SessionStatus,
  /**
   * Why it is unreachable. Only set when `availability` is "unavailable":
   * its drive is disconnected, or it was paused (its folder removed, its
   * branch safely on the remote).
   */
  unavailable_reason: SessionUnavailableReason.optional(),
  /** Epoch ms it was paused. Set only while it is. */
  paused_at: z.number().nullish(),
  /** A pause or resume under way. */
  pause_transition: SessionPauseTransition.nullish(),
  /** Why the last pause or resume failed, until the next attempt. */
  pause_error: z.string().nullish(),
  /** Which step of the last delete failed, while `status` is an error. */
  delete_failed: z.enum(["remove", "teardown"]).nullish(),
  /** Mount point the session lives on, for the message naming the drive. */
  unavailable_volume: z.string().nullish(),
  /** Mount point of the external drive holding the session; null on the boot volume. */
  volume: z.string().nullish(),
});
export type Session = z.infer<typeof Session>;

/** A repository a cross-project conversion couldn't add, and why. */
export const CrossProjectFailure = z.object({
  repo_root: z.string(),
  error: z.string(),
});
export type CrossProjectFailure = z.infer<typeof CrossProjectFailure>;

/** The session after linking repositories, and those that failed. */
export const CrossProjectResult = z.object({
  session: Session,
  failed: z.array(CrossProjectFailure),
});
export type CrossProjectResult = z.infer<typeof CrossProjectResult>;

/** A project the host knows about: a registered repo root or a related project. */
export const ProjectEntry = z.object({
  description: z.string(),
  path: z.string(),
  registered: z.boolean(),
  source: z.string(),
});
export type ProjectEntry = z.infer<typeof ProjectEntry>;

/** A sidebar folder with its members, in the order they were moved in. */
export const ProjectFolderEntry = z.object({
  id: z.string(),
  name: z.string(),
  /** The folder it sits in; absent or null at the top level. */
  parent_id: z.string().nullable().optional(),
  color: ProjectColor.nullable().optional(),
  icon: ProjectFolderIcon.nullable().optional(),
  repo_roots: z.array(z.string()),
});
export type ProjectFolderEntry = z.infer<typeof ProjectFolderEntry>;

/**
 * One snapshot of everything the host is running. A client attaching over the
 * gateway rebuilds from this on connect; local IPC never drops, so it never
 * needs it.
 */
export const HostSnapshot = z.object({
  agents: z.array(AgentInfo),
  projects: z.array(ProjectEntry),
  sessions: z.array(Session),
});
export type HostSnapshot = z.infer<typeof HostSnapshot>;

/** A file edit replayed onto a forked worktree to rewind it to a message. */
export const ForkReplayOp = z.discriminatedUnion("type", [
  z.object({
    content: z.string(),
    filePath: z.string(),
    timestampMs: z.number(),
    type: z.literal("write"),
  }),
  z.object({
    edits: z.array(
      z.object({
        newString: z.string(),
        oldString: z.string(),
        replaceAll: z.boolean().optional(),
      }),
    ),
    filePath: z.string(),
    timestampMs: z.number(),
    type: z.literal("multiEdit"),
  }),
  z.object({
    filePath: z.string(),
    newString: z.string(),
    oldString: z.string(),
    replaceAll: z.boolean().optional(),
    timestampMs: z.number(),
    type: z.literal("edit"),
  }),
]);
export type ForkReplayOp = z.infer<typeof ForkReplayOp>;

export const ForkChatResult = z.object({
  /** New Claude CLI session id for `--resume` (null when no source JSONL was truncated). */
  claude_session_id: z.string().nullable(),
});
export type ForkChatResult = z.infer<typeof ForkChatResult>;

export const ForkSessionResult = ForkChatResult.extend({ session: Session });
export type ForkSessionResult = z.infer<typeof ForkSessionResult>;

/** A directory the Claude Code CLI has chats for, offered as a project to add. */
export const CliProjectCandidate = z.object({
  path: z.string(),
  name: z.string(),
  chat_count: z.number(),
  /** Unix ms of the newest chat there. */
  last_active_at: z.number(),
  /** Already one of this host's projects. */
  added: z.boolean(),
});
export type CliProjectCandidate = z.infer<typeof CliProjectCandidate>;

/** Where a Claude Code CLI project scan or import was started. */
export const CliProjectImportSource = z.enum(["dialog", "onboarding"]);
export type CliProjectImportSource = z.infer<typeof CliProjectImportSource>;

export const CliProjectScan = z.object({
  candidates: z.array(CliProjectCandidate),
  /** The newest transcripts were read; older projects may be missing. */
  truncated: z.boolean(),
});
export type CliProjectScan = z.infer<typeof CliProjectScan>;

/** Why a worktree would be cleaned up. `over_cap` is the disk cap evicting the least recently used. */
export const WorktreeCleanupReason = z.enum(["idle", "landed", "over_cap"]);
export type WorktreeCleanupReason = z.infer<typeof WorktreeCleanupReason>;

/** What keeps a worktree that would otherwise go. */
export const WorktreeCleanupGuard = z.enum([
  "agent_running",
  "uncommitted",
  "unpushed",
  "unreadable",
]);
export type WorktreeCleanupGuard = z.infer<typeof WorktreeCleanupGuard>;

/** The policy, from app settings with defaults applied. Zero turns a rule off. */
export const WorktreeCleanupPolicy = z.object({
  /** Run the sweep on a schedule. "Clean up now" works either way. */
  enabled: z.boolean(),
  /** Days after a session merged, or its pull request closed. */
  landed_days: z.number().int().nonnegative(),
  /** Days without a commit or agent activity. */
  idle_days: z.number().int().nonnegative(),
  /** Total worktree size to stay under, in GB. */
  max_gb: z.number().nonnegative(),
});
export type WorktreeCleanupPolicy = z.infer<typeof WorktreeCleanupPolicy>;

export const WorktreeCleanupEntry = z.object({
  session_id: z.string(),
  repo_root: z.string(),
  project_name: z.string(),
  branch: z.string(),
  display_name: z.string().nullable(),
  /** Size on disk; null when it couldn't be measured. */
  bytes: z.number().nullable(),
  /** Epoch ms of the last commit or agent activity. */
  last_activity_at: z.number(),
  /** Epoch ms it was first seen merged or its pull request closed. */
  landed_at: z.number().nullable(),
  reason: WorktreeCleanupReason,
  /** Set when a guard keeps it; such an entry is never removed. */
  blocked_by: WorktreeCleanupGuard.nullable(),
});
export type WorktreeCleanupEntry = z.infer<typeof WorktreeCleanupEntry>;

export const WorktreeCleanupSweep = z.object({
  at: z.number(),
  trigger: z.enum(["manual", "scheduled"]),
  removed: z.array(WorktreeCleanupEntry),
  freed_bytes: z.number(),
  /** Removals that were attempted and failed. */
  failed: z.number().int().nonnegative(),
});
export type WorktreeCleanupSweep = z.infer<typeof WorktreeCleanupSweep>;

/** A dry run: what the policy would remove right now, and what it keeps. */
export const WorktreeCleanupPreview = z.object({
  policy: WorktreeCleanupPolicy,
  entries: z.array(WorktreeCleanupEntry),
  /** Size of every worktree session, removable or not. */
  total_bytes: z.number(),
  last_sweep: WorktreeCleanupSweep.nullable(),
});
export type WorktreeCleanupPreview = z.infer<typeof WorktreeCleanupPreview>;
/** What a restack moved, and where it stopped on a conflict. */
export const RestackResult = z.object({
  /** The session left paused on a conflict, for the resolver. */
  conflict: z
    .object({ files: z.array(z.string()), session_id: z.string() })
    .nullable(),
  /** Sessions whose open pull request was force-pushed and retargeted. */
  pushed: z.array(z.string()),
  /** Sessions rebased onto their parent's new tip. */
  restacked: z.array(z.string()),
});
export type RestackResult = z.infer<typeof RestackResult>;

/** What a stack layer needs: a rebase onto its parent, or a retarget after its parent merged. */
export const StackLayerHealth = z.enum(["needs_restack", "parent_merged"]);
export type StackLayerHealth = z.infer<typeof StackLayerHealth>;

/** One branch of a stack, recognized from git and the code host. */
export const StackLayer = z.object({
  branch: z.string(),
  tip: z.string(),
  /** The parent's last commit, or the trunk commit the bottom layer grew from: its diff starts here. */
  base: z.string(),
  parent: z.string().nullable(),
  commit_count: z.number().int(),
  pull_request: SessionPullRequest.nullable(),
  health: z.array(StackLayerHealth),
  /** The layer the session has checked out. */
  is_current: z.boolean(),
  /** How far to indent it: a straight line stays at 0, each fork's branches step in one. */
  depth: z.number().int(),
});
export type StackLayer = z.infer<typeof StackLayer>;

/** The branch stack a session's checkout belongs to: two or more layers. */
export const SessionStack = z.object({
  trunk: z.string(),
  /** Bottom first, each layer followed by the ones built on it. */
  layers: z.array(StackLayer),
});
export type SessionStack = z.infer<typeof SessionStack>;

/** Which sessions of a stack landed, and where it stopped. */
export const LandStackResult = z.object({
  landed: z.array(z.string()),
  /** Where it stopped; null when the whole stack landed. */
  stopped: z
    .object({
      /** Set when it stopped on a conflict, paused for the resolver. */
      files: z.array(z.string()).nullable(),
      reason: z.string(),
      session_id: z.string(),
    })
    .nullable(),
});
export type LandStackResult = z.infer<typeof LandStackResult>;
