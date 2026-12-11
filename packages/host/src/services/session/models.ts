/**
 * Data types for session management.
 *
 * A `Session` maps 1-to-1 with a git worktree living in the sibling
 * `<repo>-argus-worktrees/<branch>/` directory.
 */

import type { AutonomyLevel } from "../automation/models";
import type {
  DesignRef,
  LinkedIssue,
  NewAgentWorkspace,
  SessionCompareGroup,
  SessionLinkedRepo,
} from "@argus/remote-protocol";

/**
 * What a session is backed by: a git worktree, the repo root itself, or — for
 * an automation run or a scratch pad — a neutral directory that is not a
 * checkout at all.
 */
export type SessionKind =
  | "assistant"
  | "automation_host"
  | "project_root"
  | "scratch_pad"
  | "worktree";

/**
 * Lifecycle state of a session.
 *
 * Matches the frontend `SessionStatus` type in `src/lib/types.ts`.
 */
export type SessionStatus =
  | "deleting"
  | "initializing"
  | "ready"
  | { error: string };

/** Where a session's pull request stands on GitHub. */
export type SessionPullRequestState = "closed" | "draft" | "merged" | "open";

/** The newest GitHub pull request whose head is the session's branch. */
export interface SessionPullRequest {
  number: number;
  state: SessionPullRequestState;
  url: string;
}

/** A single session backed by a git worktree or the repo root. */
export interface Session {
  /** Stable UUID used as the key in `appState.sessions`. */
  id: string;
  /** Whether this is a worktree or repo-root session. */
  kind: SessionKind;
  /** The feature branch checked out in this worktree. */
  branch: string;
  /** Original display name as entered by the user. Shown in the UI when present. */
  display_name?: string | null;
  /** Optional human-readable description for the UI. */
  description: string;
  /** Absolute path to the worktree root on disk. */
  path: string;
  /** The branch's GitHub pull request; null when it has none or can't be looked up. */
  pull_request?: SessionPullRequest | null;
  /** An agent is woken when this PR's checks fail or pass, it conflicts, or someone comments. */
  pull_request_watched?: boolean;
  /** Layers in the branch stack its checkout belongs to; 0 or absent when none. */
  stack_layers?: number;
  /** Absolute path to the repository root this session belongs to. */
  repo_root: string;
  /** Current lifecycle status. */
  status: SessionStatus;
  /**
   * Sequential index assigned at creation time (for `WorkspaceEnvStrategy.sequential`).
   * Only set for non-RepoRoot sessions.
   */
  env_index?: number | null;
  /** The branch this session was created from (e.g. "main"). */
  base_branch?: string | null;
  /** The session this one is stacked on; its branch is `base_branch`. */
  parent_session_id?: string | null;
  /** The session whose agent made this worktree for a subagent; it is listed under it and goes with it. */
  spawned_by_session_id?: string | null;
  /**
   * Transient terminal id for the setup pipeline's PTY, included on the
   * response from `create_session` so the renderer can attach a Setup tab
   * synchronously — avoiding a race against the `session:setup_terminal`
   * event. Not persisted; absent on subsequent session listings.
   */
  setup_terminal_id?: string | null;
  /**
   * Default LLM runner for agents spawned in this session (e.g.
   * `"claude-code"`). Stamped at `create_session` time by
   * `resolveRunnerForSession`. Each agent inherits it at spawn and then owns
   * its own — `set_agent_runner` re-binds one agent until its first message,
   * after which its transcript pins it. Legacy sessions persisted before
   * this field existed default to {@link DEFAULT_RUNNER_ID} via
   * {@link sessionRunnerId} on read.
   */
  runner_id?: string | null;
  /**
   * Default model id (runner-specific shape) for agents spawned in this
   * session. `null` lets the cascade fall through to the project default,
   * app default, then runner default. Editable post-create via the
   * Runner+Model picker.
   */
  model?: string | null;
  /**
   * Claude account this session's agents and terminals authenticate as. `null`
   * follows the app-wide active account. Lets two sessions run in parallel on
   * different accounts.
   */
  claude_account_id?: string | null;
  /** The tracker issue the session was started from. */
  linked_issue?: LinkedIssue | null;
  /** Figma frames the session's work should match. */
  design_refs?: DesignRef[] | null;
  /** Set while the session is one slot of a compare run. */
  compare_group?: SessionCompareGroup | null;
  /**
   * The other repositories a cross-project session spans, besides
   * `repo_root`. Absent on a single-repo session.
   */
  linked_repos?: SessionLinkedRepo[];
  /** Set on a linked repo's session: the cross-project session it belongs to. */
  cross_project_of?: string;
  /** The branch it was created on, which existed before it (a pull request's, say): not the session's own to rewrite. */
  existing_branch?: string;
  /** The project won't push this session's branch: it's the protected default branch. */
  push_locked?: boolean;
  /** The session's base is protected, so it lands through a pull request, not a merge. */
  merge_locked?: boolean;
  /**
   * On a project root: where an agent started from its home works by default,
   * from the project's config or else the app setting.
   */
  new_agent_workspace?: NewAgentWorkspace;
  /**
   * A worktree made outside Argus and adopted from disk: the project's setup
   * never ran in it. Cleared once setup runs or the user marks it ready.
   */
  setup_pending?: boolean;
  /**
   * Whether the session's files are reachable right now. Orthogonal to
   * `status`: a session can be mid-setup *and* on a drive that just got
   * unplugged, and it has to come back as whatever it was. Absent means
   * available, so anything that predates this field reads correctly.
   */
  availability?: "available" | "unavailable";
  /** Why it is unreachable. Only set when `availability` is "unavailable". */
  unavailable_reason?: "paused" | "volume_missing";
  /** Epoch ms it was paused: its folder removed, its branch on the remote. Set only while it is. */
  paused_at?: number | null;
  /** A pause or resume under way. */
  pause_transition?: "pausing" | "resuming" | null;
  /** Why the last pause or resume failed, until the next attempt. */
  pause_error?: string | null;
  /**
   * Which step of the last delete failed, while `status` is an error. A failed
   * teardown leaves the worktree intact and can be skipped with "delete anyway".
   */
  delete_failed?: "remove" | "teardown" | null;
  /** Mount point the session lives on, for the message naming the drive. */
  unavailable_volume?: string | null;
  /** Mount point of the external drive holding the session; null on the boot volume. */
  volume?: string | null;
}

/**
 * Fallback runner id used when reading a Session that pre-dates the
 * `runner_id` field.
 */
export const DEFAULT_RUNNER_ID = "claude-code";

/**
 * Read the session's runner id, defaulting legacy sessions to
 * {@link DEFAULT_RUNNER_ID}. Use this everywhere you need a runner id —
 * never read `session.runner_id` directly.
 */
export function sessionRunnerId(session: Pick<Session, "runner_id">): string {
  return session.runner_id ?? DEFAULT_RUNNER_ID;
}

/** `existing_branch` to spread into a session or its record, absent when unset. */
export function existingBranchField(
  source: Pick<Session, "existing_branch">,
): Pick<Session, "existing_branch"> {
  return source.existing_branch
    ? { existing_branch: source.existing_branch }
    : {};
}

/**
 * The branch an automation may push as this session's own: none when the
 * session was opened on a branch that existed before it, such as a pull request's.
 */
export function ownSessionBranch(
  session: Pick<Session, "branch" | "existing_branch">,
): string | null {
  return session.existing_branch === session.branch ? null : session.branch;
}

/** A terminal to auto-open when loading a session. */
export interface TerminalConfig {
  /** Human-readable label shown on the tab. */
  name: string;
  /** Relative directory (from the session root) to start the shell in. */
  dir: string;
}

/** Strategy for computing a unique env-var value per session. */
export type WorkspaceEnvStrategy = "hash" | "sequential";

/** Config for an env var set in each session's terminals with a unique integer. */
export interface WorkspaceEnvConfig {
  /** Env var name (e.g. `ARGUS_PORT`, `RCT_METRO_PORT`). */
  name: string;
  /** Starting integer. Final value is `base_value + offset`. */
  base_value: number;
  /** Modulus for the hash strategy (default 1000). */
  range: number;
  /** How to compute the per-session offset. */
  strategy: WorkspaceEnvStrategy;
}

/**
 * A single entry in the simulator/device "Link" dropdown — either a leaf
 * link fired via `conductor open-link <url>`, or a folder grouping nested
 * entries underneath a label. Folders may themselves contain folders so
 * teams can organise long lists hierarchically (e.g. "Onboarding" →
 * "First-run" → "Step 2").
 */
export interface SimulatorDeeplinkConfig {
  /** Display name shown in the dropdown (e.g. "Settings", "Profile"). */
  label: string;
  /**
   * URL or custom-scheme deep link. Required for leaf entries; must be
   * absent on folder entries (which use `children` instead).
   */
  url?: string;
  /**
   * Nested entries when this is a folder. Mutually exclusive with `url`.
   * An empty array is treated as no children (folder hidden).
   */
  children?: SimulatorDeeplinkConfig[];
}

/** JSON-facing shape for custom browser device presets in the project config. */
export interface BrowserPresetConfig {
  /** Viewport height in CSS pixels. */
  height: number;
  /** Unique preset identifier (e.g. "iphone-15-pro"). */
  id: string;
  /** Display name shown in the preset picker. Defaults to `id`. */
  label?: string;
  /** Custom user-agent string. Defaults to a desktop Chrome UA. */
  user_agent?: string;
  /** Viewport width in CSS pixels. */
  width: number;
}

/** A related project that agents can create worktrees in and work on. */
export interface RelatedProject {
  /** Relative path from this project's root to the related project's root. */
  path: string;
  /** Human-readable description of what this project is. */
  description: string;
}

/** A single entry in the project config's `run` array. */
export interface RunCommand {
  /** User-visible label for the command (also used as its identifier). */
  title: string;
  /** Shell command to execute (e.g. `npx expo start`). */
  command: string;
  /**
   * Optional relative directory (from the session root) to run the command
   * in. Defaults to the session root.
   */
  cwd?: string;
  /**
   * If true, running the command again kills any existing session with the
   * same title first. If false, re-running while a session is already alive
   * is a no-op.
   */
  restartOnRerun: boolean;
  /**
   * Titles of other run commands that must already be running in the same
   * session before this one can start. Useful when a frontend run command
   * needs the backend's run command to be alive first. Trying to start while
   * any prerequisite is missing throws a clear error.
   */
  requires?: string[];
}

/**
 * A single entry in `setup.copy` / `setup.symlink`. Either a bare path/glob
 * string or a structured object that pairs the path with `exclude` patterns
 * pruned from the copy/symlink expansion.
 *
 * `exclude` patterns are forwarded to `rsync --exclude=<pattern>` for copy
 * entries (so subdirectories are pruned mid-tree, not just at expansion
 * time) and applied as `fast-glob` ignore patterns for symlink entries
 * (which only matters for glob-shaped paths — symlinking a literal
 * directory is a single link, so excludes have no effect there).
 */
export type SetupCopyEntry = string | { path: string; exclude?: string[] };

/** The project config's `setup` block. */
export interface SetupConfig {
  /**
   * Directories/files to copy from the main repo into the new worktree.
   * Supports glob patterns (e.g. "*.env", "packages/*\/node_modules") and,
   * when expressed as an object, per-entry `exclude` patterns (e.g.
   * `{ path: ".claude", exclude: ["projects/**\/worktrees/**"] }`).
   */
  copy: SetupCopyEntry[];
  /**
   * Files to symlink from the main repo into the new worktree.
   * Supports glob patterns (e.g. "*.env", "**\/.env.local") and the same
   * object form as `copy` — although `exclude` is only meaningful for
   * glob-shaped entries.
   */
  symlink: SetupCopyEntry[];
  /**
   * Shell commands to execute inside the new worktree after copy/symlink.
   * Each entry is passed verbatim to `sh -c`.
   */
  commands: string[];
}

/** The project config's `teardown` block. */
export interface TeardownConfig {
  /**
   * Shell commands run in the worktree, with `workspace_env` set, before it is
   * removed (e.g. `docker compose down`). Each entry is passed to `sh -c`.
   */
  commands: string[];
}

/** Read the path string from a `SetupCopyEntry` regardless of its shape. */
export function setupEntryPath(entry: SetupCopyEntry): string {
  return typeof entry === "string" ? entry : entry.path;
}

/** Read the exclude list from a `SetupCopyEntry` (empty for bare strings). */
export function setupEntryExcludes(entry: SetupCopyEntry): string[] {
  return typeof entry === "string" ? [] : (entry.exclude ?? []);
}

/** Runtime platform a session targets. Drives which device-specific sections
 * appear in the agent system prompt. */
export type RuntimePlatform = "android" | "ios" | "tvos" | "web";

/**
 * Project-level default LLM runner + model. Either field may be absent —
 * the resolver cascade (agent override → session → project → app default)
 * fills in whichever the user hasn't pinned. An unknown `runner` id is
 * tolerated at parse time (logged as a warning) so the resolver can fall
 * back gracefully if a runner is removed/renamed in a future release.
 */
export interface LlmConfig {
  /** Runner id, e.g. "claude-code". When null/absent, falls back to the
   * app-level default runner. */
  runner?: string | null;
  /** Default model id for this project, in whatever shape the runner
   * accepts. When null/absent, the runner picks its own default. */
  model?: string | null;
}

/** A project's parsed config, as stored by the host. */
export interface ArgusConfig {
  /** Setup instructions run once when a new session is created. */
  setup: SetupConfig;
  /** Commands run in the worktree before it is removed. */
  teardown?: TeardownConfig | null;
  /** Terminals to auto-open when a session is selected. */
  terminals: TerminalConfig[];
  /** Env vars with a unique integer per session (e.g. for port allocation). */
  workspace_env: WorkspaceEnvConfig[];
  /** Ordered list of run commands shown in the app's run menu. */
  run: RunCommand[];
  /** Related projects that agents can create worktrees in and work on. */
  related_projects?: RelatedProject[];
  /** Default URL to load in the embedded web browser (e.g. "http://localhost:3000"). */
  browser_url?: string | null;
  /**
   * The project's icon, repo-relative: a PNG or ICO, an `.appiconset` or an
   * Icon Composer `.icon` folder. Absent lets Argus find one.
   */
  icon?: string | null;
  /** Custom browser device presets for the web browser panel. */
  browser_presets: BrowserPresetConfig[];
  /**
   * Branches that must be updated through a pull request instead of a direct
   * merge (e.g. `["main", "master"]`). Workspaces whose base branch is
   * protected surface a "Push & open PR" flow instead of "Merge".
   */
  protected_branches: string[];
  /**
   * Preferred default source branch for new sessions (e.g. `"staging"`,
   * `"develop"`). When set, the Create-Session dialog preselects this
   * branch instead of falling back to `main`/`master`. Branch must exist
   * locally to be picked; otherwise the fallback chain runs.
   */
  default_base_branch?: string | null;
  /**
   * When true, the project can only have one runtime (run command) active at
   * a time across all its sessions. Pressing Run while another session in the
   * same repo is already running prompts the user to stop the other runtime
   * or cancel.
   */
  single_runtime?: boolean | null;
  /**
   * Where an agent started from the project's home works by default: the
   * checkout itself, or a new worktree. Absent follows the app setting.
   */
  new_agent_workspace?: NewAgentWorkspace | null;
  /**
   * When true, an agent whose turn ends on a spent plan usage limit is sent
   * "continue" automatically once the limit resets.
   */
  auto_continue_on_limit?: boolean | null;
  /**
   * When true, an agent whose turn ends on a spent plan usage limit moves to
   * the signed-in Claude account with the most usage left and continues there.
   */
  auto_switch_account_on_limit?: boolean | null;
  /**
   * The Claude account new sessions and agents in this project run as when
   * the session pins none. Unknown or signed-out falls back to the active one.
   */
  claude_account_id?: string | null;
  /**
   * When true, the repo's default branch is treated as protected and is
   * never pushed from Argus: sessions open a pull request instead.
   */
  protect_default_branch?: boolean | null;
  /**
   * When true (the default), an agent asking for a session on a branch that
   * is already a layer of another session's stack is sent to that session.
   */
  one_session_per_stack?: boolean | null;
  /**
   * Glob-driven release-note patterns surfaced on the session home screen.
   * An alternative to `@changesets/cli` for projects that keep release
   * notes as plain text / structured files (e.g. one `.txt` per ticket).
   *
   * Each entry is either a bare glob string or a `{ glob, format, labels }`
   * object that also tells Argus how to parse the file and which fields to
   * surface as Badges next to the filename.
   */
  release_note_patterns: ReleaseNotePatternConfig[];
  /**
   * Deep links surfaced as a dropdown on the runtime toolbar's "Link" button.
   * Each entry fires `conductor open-link <url> --device <id>` against the
   * currently connected simulator/emulator.
   */
  simulator_deeplinks: SimulatorDeeplinkConfig[];
  /**
   * How often (in minutes) Argus should automatically run `git fetch --prune`
   * in the background for this project. Set to 0 or omit to disable
   * auto-fetch entirely.
   */
  auto_fetch_minutes?: number | null;
  /**
   * Project-level default LLM runner + model. Used as the cascade step
   * between agent/session overrides and the app-level default. The runner
   * is bound at session creation; the model is re-resolved per agent
   * spawn. Either field may be absent.
   */
  llm?: LlmConfig | null;
  /**
   * Tools disabled for everyone working on this project. Effective enable =
   * userToggle AND !projectDisabled. A project can mask tools off (e.g. a
   * server-only repo turning off device-* tools) but cannot force a tool
   * on if the user has it off. List the tool id strings; unknown ids are
   * ignored. Parsed in `argusConfigNormalize.ts`.
   */
  tools?: { disabled?: string[] } | null;
  /**
   * How far Argus automations may go in this repo. The ceiling caps the app
   * default and the automation's own setting — a repo can always ask for less
   * autonomy, never more. Parsed in `session/setup.ts`.
   */
  automations?: ProjectAutomationConfig | null;
  /**
   * Reusable worktree folders. A released folder is reset to a pristine
   * checkout; only ignored paths matching `keep` survive into the next session.
   */
  worktree_pool?: WorktreePoolConfig | null;
  /** Build output in this project's worktree folders that disk cleanup may delete. */
  disk_cleanup?: DiskCleanupConfig | null;
}

/** The project config's `disk_cleanup` block. */
export interface DiskCleanupConfig {
  disposable?: DisposableRule[];
}

/** Ignored or untracked paths matching `glob`, older than `older_than_days` when set. */
export interface DisposableRule {
  glob: string;
  older_than_days?: number | null;
}

/** The project config's `worktree_pool` block. */
export interface WorktreePoolConfig {
  /** False gives every session a fresh folder. Defaults to true. */
  enabled?: boolean | null;
  /** Gitignore-style patterns of ignored build caches kept across sessions. */
  keep?: string[];
}

/** The project config's `automations` block. Every field is optional. */
export interface ProjectAutomationConfig {
  /** Highest rung any automation may reach in this repo. */
  autonomy_ceiling?: AutonomyLevel | null;
  /** Automation ids or template ids this repo opts out of entirely. */
  disabled?: string[];
  /** Globs no automation-started branch may touch. Added to the automation's own list. */
  path_denylist?: string[];
}

/** Tone for label badges, mirrored from Peacock's `Badge.tone`. */
export type ReleaseNoteLabelTone = "accent" | "neutral" | "success" | "warning";

/**
 * Format used to parse a release-note file before extracting labels.
 *
 * - `regex` — line-anchored regex per label.
 * - `json` / `yaml` / `xml` — parse, then resolve dotted paths into the tree.
 * - `changesets` — `@changesets/cli` format. YAML frontmatter declaring
 *   `"<package>": <bump>` entries becomes the badge labels (one per
 *   package), and the body after the closing `---` becomes the entry's
 *   visible content. Any user-provided `labels` are ignored — they're
 *   derived from the frontmatter instead.
 */
export type ReleaseNoteFormat =
  | "changesets"
  | "json"
  | "regex"
  | "xml"
  | "yaml";

/** A single label extracted from a release-note file and shown as a Badge. */
export interface ReleaseNoteLabelConfig {
  /** Display name shown on the badge (e.g. "type", "platform"). */
  name: string;
  /**
   * For `format: "regex"` — a regex with one capture group, applied with
   * `m`/`i` flags. The capture is the badge value. Example: `^Type:\s*(.+)$`.
   *
   * For `format: "json" | "yaml" | "xml"` — a dotted path into the parsed
   * object. Array indices use numeric segments (e.g. `meta.tags.0`).
   */
  selector: string;
  /** Optional Peacock badge tone. Defaults to "neutral". */
  tone?: ReleaseNoteLabelTone | null;
}

/** Structured form of a single `release_note_patterns` entry. */
export interface ReleaseNotePatternConfig {
  /** Glob pattern (repo-root relative). Uses git's `:(glob)` pathspec semantics. */
  glob: string;
  /**
   * How to parse the file before extracting labels. Defaults to `"regex"`,
   * which is also the only format that does not depend on the file being
   * valid JSON/YAML/XML — labels are extracted line-by-line with regex.
   */
  format: ReleaseNoteFormat;
  /** Labels to extract and show as Badges. Empty = filename + status only. */
  labels: ReleaseNoteLabelConfig[];
}

/** Default/empty `SetupConfig`. */
export function defaultSetupConfig(): SetupConfig {
  return { copy: [], symlink: [], commands: [] };
}

/** Default/empty `ArgusConfig`. */
export function defaultArgusConfig(): ArgusConfig {
  return {
    setup: defaultSetupConfig(),
    teardown: null,
    terminals: [],
    workspace_env: [],
    run: [],
    related_projects: [],
    browser_url: null,
    icon: null,
    browser_presets: [],
    protected_branches: [],
    default_base_branch: null,
    single_runtime: false,
    new_agent_workspace: null,
    auto_continue_on_limit: false,
    auto_switch_account_on_limit: false,
    claude_account_id: null,
    protect_default_branch: false,
    release_note_patterns: [],
    simulator_deeplinks: [],
    auto_fetch_minutes: null,
    llm: null,
    tools: null,
    automations: null,
    worktree_pool: null,
    disk_cleanup: null,
  };
}
