import { pinSessionClaudeAccount } from "@argus/claude-accounts";
import { defineTypedCommand } from "../services/command/registry";
import { diskUsage, reclaimDisk } from "../services/diskCleanup/service";
import {
  importCliProjects,
  scanCliProjectsForClients,
} from "../services/externalChats/projectScan";
import { collectAllProjects } from "../services/mcp/projectDiscovery";
import {
  setProjectMuted,
  setSessionMuted,
} from "../services/notifications/mutes";
import {
  createScratchPad,
  listScratchPads,
} from "../services/scratchPad/manager";
import { makeCrossProjectSession } from "../services/session/crossProject";
import { getSession, hydrateHostState } from "../services/session/hostState";
import {
  addRepoRoot,
  clearSessionSetupError,
  createHeadSession,
  createSession,
  deleteSession,
  forkChatInSession,
  forkSession,
  listSessions,
  removeRepoRoot,
  renameSession,
  renameSessionBranch,
  retrySessionSetup,
} from "../services/session/manager";
import { pauseSession } from "../services/session/pause/pause";
import { resumeSession } from "../services/session/pause/resume";
import {
  createProjectFolder,
  deleteProjectFolder,
  listProjectFolders,
  moveProjectToFolder,
  renameProjectFolder,
  setProjectColor,
  setProjectFolderAppearance,
} from "../services/session/projectFolders";
import {
  reorderProject,
  reorderProjectFolder,
} from "../services/session/projectOrder";
import { setSessionDesignRefs } from "../services/session/sessionOps";
import { previewCleanup, runCleanup } from "../services/worktreeCleanup/sweep";

export function registerSessionCommands(): void {
  defineTypedCommand("add_repo_root", (p) => addRepoRoot(p.path));
  defineTypedCommand("remove_repo_root", (p) => removeRepoRoot(p.path));
  defineTypedCommand("list_projects", () => collectAllProjects());
  defineTypedCommand("list_project_folders", () => listProjectFolders());
  defineTypedCommand("create_project_folder", (p) =>
    createProjectFolder(p.name, p.parentId ?? null),
  );
  defineTypedCommand("rename_project_folder", (p) =>
    renameProjectFolder(p.id, p.name),
  );
  defineTypedCommand("delete_project_folder", (p) => deleteProjectFolder(p.id));
  defineTypedCommand("set_project_folder_appearance", (p) =>
    setProjectFolderAppearance(p.id, p.color, p.icon),
  );
  defineTypedCommand("set_project_color", (p) =>
    setProjectColor(p.repoRoot, p.color),
  );
  defineTypedCommand("set_project_muted", (p) =>
    setProjectMuted(p.repoRoot, p.muted),
  );
  defineTypedCommand("set_session_muted", (p) =>
    setSessionMuted(p.id, p.muted),
  );
  defineTypedCommand("move_project_to_folder", (p) =>
    moveProjectToFolder(p.repoRoot, p.folderId),
  );
  defineTypedCommand("reorder_project", (p) =>
    reorderProject(p.repoRoot, p.folderId, p.beforeRepoRoot),
  );
  defineTypedCommand("reorder_project_folder", (p) =>
    reorderProjectFolder(p.id, p.parentId, p.beforeId),
  );
  defineTypedCommand("scan_cli_projects", (p) =>
    scanCliProjectsForClients(p.source),
  );
  defineTypedCommand("import_cli_projects", (p) =>
    importCliProjects(p.paths, p.source),
  );
  defineTypedCommand("state_hydrate", () => hydrateHostState());
  defineTypedCommand("list_sessions", (p) => listSessions(p.repoRoot));
  defineTypedCommand("list_scratch_pads", () => listScratchPads());
  defineTypedCommand("create_scratch_pad", (p) =>
    createScratchPad({ name: p.name }),
  );
  defineTypedCommand("create_session", (p) =>
    createSession(
      p.repoRoot,
      p.branch,
      p.description,
      p.useExistingBranch,
      p.baseBranch,
      p.llm,
      {
        designRefs: p.designRefs,
        linkedIssue: p.linkedIssue,
        parentSessionId: p.parentSessionId,
      },
    ),
  );
  defineTypedCommand("create_project_root_session", (p) =>
    createHeadSession(p.repoRoot),
  );
  defineTypedCommand("delete_session", (p) =>
    deleteSession(p.id, p.shouldDeleteBranch, {
      skipTeardown: p.skipTeardown,
    }),
  );
  defineTypedCommand("pause_session", (p) => pauseSession(p.id, "manual"));
  defineTypedCommand("resume_session", (p) => resumeSession(p.id));
  defineTypedCommand("rename_session", (p) =>
    renameSession(p.id, p.displayName),
  );
  defineTypedCommand("rename_session_branch", (p) =>
    renameSessionBranch(p.id, p.branch),
  );
  defineTypedCommand("make_cross_project_session", (p) =>
    makeCrossProjectSession(p.id, p.repoRoots),
  );
  defineTypedCommand("clear_session_setup_error", (p) =>
    clearSessionSetupError(p.id),
  );
  defineTypedCommand("retry_session_setup", (p) => retrySessionSetup(p.id));
  defineTypedCommand("fork_session", (p) =>
    forkSession(
      p.sourceSessionId,
      p.branch,
      p.description,
      p.forkTimestampMs,
      p.forkTurnNumber,
      p.sourceClaudeSessionId,
      p.replayOps,
    ),
  );
  defineTypedCommand("fork_chat_in_session", (p) =>
    forkChatInSession(
      p.sourceSessionId,
      p.sourceClaudeSessionId,
      p.forkTimestampMs,
      p.forkTurnNumber,
    ),
  );
  defineTypedCommand("set_session_design_refs", (p) =>
    setSessionDesignRefs(p.sessionId, p.refs),
  );
  defineTypedCommand("set_session_claude_account", (p) =>
    pinSessionClaudeAccount(
      p.sessionId,
      p.accountId ?? null,
      p.agentId ?? null,
    ),
  );
  defineTypedCommand("get_session", (p) => getSession(p.id));
  defineTypedCommand("worktree_cleanup_preview", () => previewCleanup());
  defineTypedCommand("worktree_cleanup_run", () => runCleanup("manual"));
  defineTypedCommand("disk_usage", () => diskUsage());
  defineTypedCommand("disk_reclaim", (p) =>
    reclaimDisk("manual", p.categories),
  );
}
