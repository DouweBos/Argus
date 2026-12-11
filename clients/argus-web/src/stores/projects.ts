/**
 * Projects, their sessions and agents, and the recent-agents list. Mirrors
 * `HostStore+Sessions`. Agents are listed per project, across every session
 * including the project root.
 */

import { create } from "zustand";
import { asProjectColor, setProjectColorOverrides } from "@argus/peacock";
import {
  describeError,
  INITIAL_LOAD,
  isQuietError,
  type LoadState,
  canNestFolder,
  reorderFolders,
  withoutFolder,
} from "@argus/client-core";
import type {
  ProjectColor,
  ProjectFolder,
  ProjectFolderIcon,
  RemoteAgentStatus,
  RemoteProject,
  RemoteSession,
  ResultOf,
  SessionWorkflowStatus,
} from "../lib/protocol";
import { request } from "../lib/request";
import { currentTransport } from "./connection";

/** A poll, a tab resume or a reconnect reload, rather than something the user asked for. */
export interface RefreshOptions {
  background?: boolean;
}

export interface CreateSessionParams {
  repoRoot: string;
  branch: string;
  description: string;
  useExistingBranch?: boolean;
  baseBranch?: string;
}

interface ProjectsState {
  projects: RemoteProject[];
  /** Sidebar folders in order; null while the host predates folders. */
  folders: ProjectFolder[] | null;
  /** The host takes folder colours, icons and project colours; older ones fail those calls. */
  looksSupported: boolean;
  /** How the last `projects.list` went, for the list's `LoadPhase`. */
  projectsLoad: LoadState;
  sessionsByRepo: Record<string, RemoteSession[]>;
  agentsByRepo: Record<string, RemoteAgentStatus[]>;
  /** All agents across every project, for the home "Recent agents" section. */
  recentAgents: RemoteAgentStatus[];

  refreshProjects: (options?: RefreshOptions) => Promise<void>;
  /** Inside `parentId` when given, else at the top level. */
  createFolder: (name: string, parentId?: string | null) => Promise<ProjectFolder>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  /** Its projects and subfolders move up to its parent; none are removed. */
  deleteFolder: (folderId: string) => Promise<void>;
  /** Null moves it back to the top level. */
  moveToFolder: (repoRoot: string, folderId: string | null) => Promise<void>;
  /** Into `folderId` (null = top level) just before `beforeRepoRoot`, or last there when null. */
  reorderProject: (
    repoRoot: string,
    folderId: string | null,
    beforeRepoRoot: string | null,
  ) => Promise<void>;
  /** Into `parentId` (null = top level) just before `beforeFolderId`, or last there when null. */
  reorderFolder: (
    folderId: string,
    parentId: string | null,
    beforeFolderId: string | null,
  ) => Promise<void>;
  /** Null keeps the default look. */
  setFolderAppearance: (
    folderId: string,
    color: ProjectColor | null,
    icon: ProjectFolderIcon | null,
  ) => Promise<void>;
  /** Null goes back to the colour its path picks. */
  setProjectColor: (repoRoot: string, color: ProjectColor | null) => Promise<void>;
  loadRecentAgents: () => Promise<void>;
  loadSessions: (repoRoot: string) => Promise<void>;
  loadAgents: (repoRoot: string) => Promise<void>;
  createSession: (params: CreateSessionParams) => Promise<RemoteSession>;
  deleteSession: (
    id: string,
    repoRoot: string,
    deleteBranch?: boolean,
  ) => Promise<void>;
  renameSession: (id: string, repoRoot: string, name: string) => Promise<void>;
  /** Null follows the pull request again; `note` undefined keeps it, empty clears it. */
  setSessionStatus: (
    session: RemoteSession,
    status: SessionWorkflowStatus | null,
    note?: string,
  ) => Promise<void>;
  setSessionUnread: (session: RemoteSession, unread: boolean) => Promise<void>;
  /** Hide it from the lists, worktree kept, or restore it. */
  setSessionArchived: (
    session: RemoteSession,
    archived: boolean,
  ) => Promise<void>;
  renameSessionBranch: (
    id: string,
    repoRoot: string,
    branch: string,
  ) => Promise<void>;
  /** Remove its folder in the background; refused with every reason it can't be. */
  pauseSession: (session: RemoteSession) => Promise<ResultOf<"sessions.pause">>;
  /** Check its branch out again; rejects with a readable reason when it can't. */
  resumeSession: (session: RemoteSession) => Promise<void>;
}

/** Both fetch from the remote before answering, which can outlast the default timeout. */
const PAUSE_TIMEOUT_MS = 60_000;

const EMPTY = {
  projects: [],
  folders: null,
  looksSupported: false,
  projectsLoad: INITIAL_LOAD,
  sessionsByRepo: {},
  agentsByRepo: {},
  recentAgents: [],
} satisfies Partial<ProjectsState>;

export const useProjectsStore = create<ProjectsState>()((set, get) => ({
  ...EMPTY,

  refreshProjects: async (options) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    try {
      const { projects, folders, project_looks } = await request(
        t,
        "projects.list",
        {},
      );
      set({
        projects,
        folders: folders ?? null,
        looksSupported: project_looks === true,
        projectsLoad: { loaded: true, error: null },
      });
    } catch (err) {
      // The connection badge already says it's down; the next `ready` retries.
      if (!isQuietError(err, options?.background ?? false)) {
        set({ projectsLoad: { loaded: true, error: describeError(err) } });
      }
      throw err;
    }
  },

  createFolder: async (name, parentId) => {
    const { folder } = await request(
      connected(),
      "projects.create_folder",
      parentId ? { name, parent_id: parentId } : { name },
    );
    set((s) => ({ folders: [...(s.folders ?? []), folder] }));
    resync();

    return folder;
  },

  renameFolder: async (folderId, name) => {
    const t = connected();
    set((s) => ({
      folders: (s.folders ?? []).map((f) =>
        f.id === folderId ? { ...f, name } : f,
      ),
    }));
    await settle(
      request(t, "projects.rename_folder", { folder_id: folderId, name }),
    );
  },

  deleteFolder: async (folderId) => {
    const t = connected();
    set((s) => {
      const parentId =
        s.folders?.find((f) => f.id === folderId)?.parent_id ?? null;

      return {
        folders: withoutFolder(s.folders ?? [], folderId),
        projects: s.projects.map((p) =>
          p.folder_id === folderId ? { ...p, folder_id: parentId } : p,
        ),
      };
    });
    await settle(
      request(t, "projects.delete_folder", { folder_id: folderId }),
    );
  },

  moveToFolder: async (repoRoot, folderId) => {
    const t = connected();
    set((s) => ({
      projects: s.projects.map((p) =>
        p.repo_root === repoRoot ? { ...p, folder_id: folderId } : p,
      ),
    }));
    await settle(
      request(t, "projects.move_to_folder", {
        repo_root: repoRoot,
        folder_id: folderId,
      }),
    );
  },

  reorderProject: async (repoRoot, folderId, beforeRepoRoot) => {
    const t = connected();
    set((s) => ({
      projects: reorderedProjects(s.projects, repoRoot, folderId, beforeRepoRoot),
    }));
    await settle(
      request(t, "projects.reorder", {
        repo_root: repoRoot,
        folder_id: folderId,
        before_repo_root: beforeRepoRoot,
      }),
    );
  },

  reorderFolder: async (folderId, parentId, beforeFolderId) => {
    const t = connected();
    const folders = reorderFolders(
      get().folders ?? [],
      folderId,
      parentId,
      beforeFolderId,
    );
    if (!folders || !canNestFolder(get().folders, folderId, parentId)) {
      return;
    }
    set({ folders });
    await settle(
      request(t, "projects.reorder_folder", {
        folder_id: folderId,
        parent_id: parentId,
        before_folder_id: beforeFolderId,
      }),
    );
  },

  setFolderAppearance: async (folderId, color, icon) => {
    const t = connected();
    set((s) => ({
      folders: (s.folders ?? []).map((f) =>
        f.id === folderId ? { ...f, color, icon } : f,
      ),
    }));
    await settle(
      request(t, "projects.set_folder_appearance", {
        folder_id: folderId,
        color,
        icon,
      }),
    );
  },

  setProjectColor: async (repoRoot, color) => {
    const t = connected();
    set((s) => ({
      projects: s.projects.map((p) =>
        p.repo_root === repoRoot ? { ...p, color } : p,
      ),
    }));
    await settle(
      request(t, "projects.set_color", { repo_root: repoRoot, color }),
    );
  },

  loadRecentAgents: async () => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    const { agents } = await request(t, "agents.list", {});
    set({ recentAgents: agents });
  },

  loadSessions: async (repoRoot) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    const { sessions } = await request(t, "sessions.list", {
      repo_root: repoRoot,
    });
    set((s) => ({
      sessionsByRepo: { ...s.sessionsByRepo, [repoRoot]: sessions },
    }));
  },

  loadAgents: async (repoRoot) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    const { agents } = await request(t, "agents.list", {
      repo_root: repoRoot,
    });
    set((s) => ({ agentsByRepo: { ...s.agentsByRepo, [repoRoot]: agents } }));
  },

  createSession: async (params) => {
    const t = currentTransport();
    if (!t) {
      throw new Error("not connected");
    }
    const { session } = await request(t, "sessions.create", {
      repo_root: params.repoRoot,
      branch: params.branch,
      description: params.description,
      ...(params.useExistingBranch ? { use_existing_branch: true } : {}),
      ...(params.baseBranch ? { base_branch: params.baseBranch } : {}),
    });

    return session;
  },

  deleteSession: async (id, repoRoot, deleteBranch) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.delete", {
      id,
      ...(deleteBranch ? { delete_branch: true } : {}),
    });
    await Promise.all([
      get()
        .loadSessions(repoRoot)
        .catch(() => {}),
      get()
        .loadAgents(repoRoot)
        .catch(() => {}),
    ]);
  },

  renameSession: async (id, repoRoot, name) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.rename", { id, display_name: name });
    await get()
      .loadSessions(repoRoot)
      .catch(() => {});
  },

  setSessionStatus: async (session, status, note) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.set_status", {
      session_id: session.id,
      status,
      ...(note === undefined ? {} : { note }),
    });
    await get()
      .loadSessions(session.repo_root)
      .catch(() => {});
  },

  setSessionArchived: async (session, archived) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.archive", { session_id: session.id, archived });
    await get()
      .loadSessions(session.repo_root)
      .catch(() => {});
  },

  setSessionUnread: async (session, unread) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.set_unread", { session_id: session.id, unread });
    await get()
      .loadSessions(session.repo_root)
      .catch(() => {});
  },

  renameSessionBranch: async (id, repoRoot, branch) => {
    const t = currentTransport();
    if (!t) {
      return;
    }
    await request(t, "sessions.rename_branch", { id, branch });
    await get()
      .loadSessions(repoRoot)
      .catch(() => {});
  },

  pauseSession: async (session) => {
    const result = await request(
      connected(),
      "sessions.pause",
      { session_id: session.id },
      { timeoutMs: PAUSE_TIMEOUT_MS },
    );
    if (result.accepted) {
      await get()
        .loadSessions(session.repo_root)
        .catch(() => {});
    }

    return result;
  },

  resumeSession: async (session) => {
    try {
      await request(
        connected(),
        "sessions.resume",
        { session_id: session.id },
        { timeoutMs: PAUSE_TIMEOUT_MS },
      );
    } finally {
      // A refusal can still have recorded `pause_error` on the session.
      await get()
        .loadSessions(session.repo_root)
        .catch(() => {});
    }
  },
}));

/** The host's reorder, applied locally: a `before` outside the folder puts it last there. */
export function reorderedProjects(
  projects: RemoteProject[],
  repoRoot: string,
  folderId: string | null,
  beforeRepoRoot: string | null,
): RemoteProject[] {
  const moving = projects.find((p) => p.repo_root === repoRoot);
  if (!moving) {
    return projects;
  }
  const rest = projects.filter((p) => p.repo_root !== repoRoot);
  const at = rest.findIndex(
    (p) =>
      p.repo_root === beforeRepoRoot && (p.folder_id ?? null) === folderId,
  );
  const moved = { ...moving, folder_id: folderId };

  return at < 0
    ? [...rest, moved]
    : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

function connected() {
  const t = currentTransport();
  if (!t) {
    throw new Error("not connected");
  }

  return t;
}

// Every project badge reads its picked colour through Peacock's one lookup.
useProjectsStore.subscribe((state, previous) => {
  if (state.projects !== previous.projects) {
    setProjectColorOverrides(
      state.projects.flatMap((p) => {
        const color = asProjectColor(p.color);

        return color ? [[p.repo_root, color] as [string, ProjectColor]] : [];
      }),
    );
  }
});

/** The host's list is the truth: refetch it, which also undoes an optimistic change. */
function resync(): void {
  useProjectsStore
    .getState()
    .refreshProjects({ background: true })
    .catch(() => {});
}

/** Folder changes show at once; the host's answer, or its failure, settles them. */
async function settle(call: Promise<unknown>): Promise<void> {
  try {
    await call;
  } finally {
    resync();
  }
}

/** `agent.status`: update the agent wherever it is listed. */
export function receiveListedAgentStatus(agent: RemoteAgentStatus): void {
  useProjectsStore.setState((s) => {
    const agentsByRepo = { ...s.agentsByRepo };
    let listed = false;
    for (const [repo, list] of Object.entries(agentsByRepo)) {
      if (list.some((x) => x.agent_id === agent.agent_id)) {
        listed = true;
        agentsByRepo[repo] = list.map((x) =>
          x.agent_id === agent.agent_id ? agent : x,
        );
      }
    }
    // A new agent lands in its project's list without waiting for the next poll.
    const repo = listed
      ? undefined
      : Object.entries(s.sessionsByRepo).find(([, sessions]) =>
          sessions.some((x) => x.id === agent.session_id),
        )?.[0];
    if (repo && agentsByRepo[repo]) {
      agentsByRepo[repo] = [...agentsByRepo[repo], agent];
    }
    const recentAgents = s.recentAgents.some(
      (x) => x.agent_id === agent.agent_id,
    )
      ? s.recentAgents.map((x) => (x.agent_id === agent.agent_id ? agent : x))
      : [agent, ...s.recentAgents];

    return { agentsByRepo, recentAgents };
  });
}

/** The project a repo root names, once the list has it. */
export function projectFor(repoRoot: string): RemoteProject | undefined {
  return useProjectsStore
    .getState()
    .projects.find((p) => p.repo_root === repoRoot);
}

/**
 * `sessions.changed`: a named repo reloads just its lists; null means the
 * computer couldn't say which, so every list held is refetched. A repo never
 * listed has nothing to refresh.
 */
export function receiveSessionsChanged(repoRoot: string | null): void {
  const { sessionsByRepo, agentsByRepo, loadSessions, loadAgents } =
    useProjectsStore.getState();
  const repos = repoRoot
    ? [repoRoot]
    : [...new Set([...Object.keys(sessionsByRepo), ...Object.keys(agentsByRepo)])];
  for (const repo of repos) {
    if (sessionsByRepo[repo] !== undefined) {
      loadSessions(repo).catch(() => {});
    }
    if (agentsByRepo[repo] !== undefined) {
      loadAgents(repo).catch(() => {});
    }
  }
}

/** `projects.changed`: a project was opened or closed on the computer. */
export function receiveProjectsChanged(): void {
  useProjectsStore
    .getState()
    .refreshProjects({ background: true })
    .catch(() => {});
}

/** The session on screen, so the host keeps a warm agent there; resent on every `ready`. */
let viewing: { sessionId: string | null; runnerId: string | null } = {
  sessionId: null,
  runnerId: null,
};

function sendViewing(): void {
  const t = currentTransport();
  if (!t) {
    return;
  }
  request(t, "sessions.viewing", {
    session_id: viewing.sessionId,
    ...(viewing.runnerId ? { runner_id: viewing.runnerId } : {}),
  }).catch(() => {});
}

export function setViewingSession(
  sessionId: string | null,
  runnerId: string | null = null,
): void {
  if (viewing.sessionId === sessionId && viewing.runnerId === runnerId) {
    return;
  }
  viewing = { sessionId, runnerId };
  sendViewing();
}

/** A fresh channel: the host forgot what this tab was looking at. */
export function resendViewing(): void {
  if (viewing.sessionId) {
    sendViewing();
  }
}

export function resetProjects(): void {
  viewing = { sessionId: null, runnerId: null };
  useProjectsStore.setState(EMPTY);
}
