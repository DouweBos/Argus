import { z } from "zod";
import { DiskCategory, DiskReclaim, DiskUsage } from "../models/disk";
import { DesignRef, LinkedIssue } from "../models/integrations";
import { ProjectColor, ProjectFolderIcon } from "../models/projectLook";
import {
  CliProjectImportSource,
  CliProjectScan,
  CrossProjectResult,
  ForkChatResult,
  ForkReplayOp,
  ForkSessionResult,
  HostSnapshot,
  PauseSessionResult,
  ProjectEntry,
  ProjectFolderEntry,
  Session,
  WorktreeCleanupPreview,
  WorktreeCleanupSweep,
} from "../models/sessions";
import { type CommandSpec, NoParams, Void } from "./spec";

const RepoPath = z.object({ path: z.string() });
const RepoRoot = z.object({ repoRoot: z.string() });
const SessionId = z.object({ id: z.string() });

export const SESSION_COMMANDS = {
  add_repo_root: { tier: "admin", params: RepoPath, result: Void },
  remove_repo_root: { tier: "admin", params: RepoPath, result: Void },
  /** Sidebar folders grouping projects, in order, with their members. */
  list_project_folders: {
    tier: "admin",
    params: NoParams,
    result: z.array(ProjectFolderEntry),
  },
  /** At the top level, or inside `parentId`. */
  create_project_folder: {
    tier: "admin",
    params: z.object({
      name: z.string().trim().min(1),
      parentId: z.string().nullable().optional(),
    }),
    result: z.object({ id: z.string(), name: z.string() }),
  },
  rename_project_folder: {
    tier: "admin",
    params: z.object({ id: z.string(), name: z.string().trim().min(1) }),
    result: Void,
  },
  /** Its projects and subfolders move up to its parent; none is removed. */
  delete_project_folder: {
    tier: "admin",
    params: z.object({ id: z.string() }),
    result: Void,
  },
  /** Its colour and icon; null keeps the default look. */
  set_project_folder_appearance: {
    tier: "admin",
    params: z.object({
      id: z.string(),
      color: ProjectColor.nullable(),
      icon: ProjectFolderIcon.nullable(),
    }),
    result: Void,
  },
  /** A project's badge colour; null goes back to the hash of its path. */
  set_project_color: {
    tier: "admin",
    params: z.object({ repoRoot: z.string(), color: ProjectColor.nullable() }),
    result: Void,
  },
  /** Silence every session of the project's banners, sounds and pushes. */
  set_project_muted: {
    tier: "admin",
    params: z.object({ repoRoot: z.string(), muted: z.boolean() }),
    result: Void,
  },
  /** Silence the session's banners, sounds and pushes; it still turns unread. */
  set_session_muted: {
    tier: "admin",
    params: z.object({ id: z.string(), muted: z.boolean() }),
    result: Void,
  },
  /** Into a folder, or back to the top level with `folderId: null`. */
  move_project_to_folder: {
    tier: "admin",
    params: z.object({ repoRoot: z.string(), folderId: z.string().nullable() }),
    result: Void,
  },
  /** Into a folder (null: the top level), just before `beforeRepoRoot`, or last there. */
  reorder_project: {
    tier: "admin",
    params: z.object({
      repoRoot: z.string(),
      folderId: z.string().nullable(),
      beforeRepoRoot: z.string().nullable(),
    }),
    result: Void,
  },
  /**
   * Into `parentId` (null: the top level), just before `beforeId` among its
   * folders, or last there. Refuses a cycle or nesting past the depth cap.
   */
  reorder_project_folder: {
    tier: "admin",
    params: z.object({
      id: z.string(),
      parentId: z.string().nullable(),
      beforeId: z.string().nullable(),
    }),
    result: Void,
  },
  /** Directories the Claude Code CLI has chats for, newest first. */
  scan_cli_projects: {
    tier: "admin",
    params: z.object({ source: CliProjectImportSource.optional() }),
    result: CliProjectScan,
  },
  /** Add the picked directories as projects; their CLI chats import on add. */
  import_cli_projects: {
    tier: "admin",
    params: z.object({
      paths: z.array(z.string()),
      source: CliProjectImportSource.optional(),
    }),
    result: z.object({ added: z.number() }),
  },
  list_projects: {
    tier: "admin",
    params: NoParams,
    result: z.array(ProjectEntry),
  },
  /**
   * One snapshot of everything this host is running. Local IPC never drops so
   * the desktop never needs it; a client attaching over the gateway does — on
   * connect and after every reconnect.
   */
  state_hydrate: { tier: "admin", params: NoParams, result: HostSnapshot },
  list_sessions: { tier: "admin", params: RepoRoot, result: z.array(Session) },
  list_scratch_pads: {
    tier: "admin",
    params: NoParams,
    result: z.array(Session),
  },
  create_scratch_pad: {
    tier: "admin",
    params: z.object({ name: z.string().nullish() }),
    result: Session,
  },
  create_session: {
    tier: "admin",
    params: RepoRoot.extend({
      branch: z.string(),
      description: z.string(),
      useExistingBranch: z.boolean().optional(),
      baseBranch: z.string().optional(),
      /** Stack on this session: branch from its branch and record it as the parent. */
      parentSessionId: z.string().optional(),
      llm: z
        .object({
          runner: z.string().nullish(),
          model: z.string().nullish(),
        })
        .optional(),
      /** Names the session after the issue and moves the issue to started. */
      linkedIssue: LinkedIssue.optional(),
      designRefs: z.array(DesignRef).optional(),
    }),
    result: Session,
  },
  create_project_root_session: {
    tier: "admin",
    params: RepoRoot,
    result: Session,
  },
  delete_session: {
    tier: "admin",
    params: SessionId.extend({
      shouldDeleteBranch: z.boolean().optional(),
      skipTeardown: z.boolean().optional(),
    }),
    result: Void,
  },
  /** Remove its folder, keeping the session, once everything in it is on the remote. */
  pause_session: {
    tier: "admin",
    params: SessionId,
    result: PauseSessionResult,
  },
  /** Check a paused session's branch out again and run the project's setup. */
  resume_session: {
    tier: "admin",
    params: SessionId,
    result: Void,
  },
  rename_session: {
    tier: "admin",
    params: SessionId.extend({ displayName: z.string() }),
    result: Void,
  },
  rename_session_branch: {
    tier: "admin",
    params: SessionId.extend({ branch: z.string() }),
    result: Void,
  },
  /** Span other projects: a worktree per repo on the session's branch name, each set up. */
  make_cross_project_session: {
    tier: "admin",
    params: SessionId.extend({ repoRoots: z.array(z.string()).min(1) }),
    result: CrossProjectResult,
  },
  clear_session_setup_error: {
    tier: "admin",
    params: SessionId,
    result: Void,
  },
  retry_session_setup: { tier: "admin", params: SessionId, result: Void },
  fork_session: {
    tier: "admin",
    params: z.object({
      sourceSessionId: z.string(),
      branch: z.string(),
      description: z.string(),
      forkTimestampMs: z.number(),
      forkTurnNumber: z.number(),
      sourceClaudeSessionId: z.string().nullish(),
      replayOps: z.array(ForkReplayOp).nullish(),
    }),
    result: ForkSessionResult,
  },
  fork_chat_in_session: {
    tier: "admin",
    params: z.object({
      sourceSessionId: z.string(),
      sourceClaudeSessionId: z.string(),
      forkTimestampMs: z.number(),
      forkTurnNumber: z.number(),
    }),
    result: ForkChatResult,
  },
  /**
   * Pin a session to a Claude account (`null` follows the active one).
   * `agentId` restarts that agent on it while it has no conversation yet.
   */
  set_session_claude_account: {
    tier: "admin",
    params: z.object({
      sessionId: z.string(),
      accountId: z.string().nullish(),
      agentId: z.string().nullish(),
    }),
    result: z.null(),
  },
  /** Figma frames the session's work should match; empty clears them. */
  set_session_design_refs: {
    tier: "admin",
    params: z.object({ sessionId: z.string(), refs: z.array(DesignRef) }),
    result: Void,
  },
  get_session: { tier: "admin", params: SessionId, result: Session.nullable() },
  /** Dry run of the worktree cleanup policy. Removes nothing. */
  worktree_cleanup_preview: {
    tier: "admin",
    params: NoParams,
    result: WorktreeCleanupPreview,
  },
  /** Remove what the preview lists as removable, now. */
  worktree_cleanup_run: {
    tier: "admin",
    params: NoParams,
    result: WorktreeCleanupSweep,
  },
  /** What Argus's build output takes up, and what can be reclaimed. Measures; removes nothing. */
  disk_usage: { tier: "admin", params: NoParams, result: DiskUsage },
  /** Reclaim what `disk_usage` lists, all categories unless narrowed. */
  disk_reclaim: {
    tier: "admin",
    params: z.object({ categories: z.array(DiskCategory).optional() }),
    result: DiskReclaim,
  },
} as const satisfies Record<string, CommandSpec>;
