/**
 * A project in the sidebar: its root checkout's header, with branch and sync
 * counts, and its sessions beneath.
 */

import { type DragEvent, type MouseEvent, useEffect } from "react";
import {
  isSessionPaused,
  PAUSED_EXPLANATION,
  sessionActivity,
  sessionTitle,
  setWorkflowStatus,
  shortAge,
  sortSessionsByRecency,
} from "@argus/client-core";
import {
  AppSidebarGroup,
  AppSidebarProjectHeader,
  AppSidebarSessionRow,
} from "@argus/peacock";
import { projectIconSrc } from "../../lib/projectIcon";
import type {
  RemoteAgentStatus,
  RemoteProject,
  RemoteSession,
} from "../../lib/protocol";
import {
  projectKey,
  projectScreen,
  type Screen,
  sessionOfScreen,
} from "../../routing/screens";
import { useConnectionStore } from "../../stores/connection";
import { useGitStore } from "../../stores/git";
import { useProjectsStore } from "../../stores/projects";
import { useSessionTriageMenu } from "./SessionTriageMenu";
import { useShellPrefs } from "./shellPrefs";

function matches(text: string | null | undefined, query: string): boolean {
  return !!text && text.toLowerCase().includes(query);
}

/** The worktrees listed under a project: a cross-project session's linked repos sit under it. */
function listedWorktrees(sessions: RemoteSession[] | undefined): RemoteSession[] {
  return sortSessionsByRecency(
    (sessions ?? []).filter(
      (s) =>
        !s.cross_project_of &&
        (s.kind === "worktree" || s.kind === "automation_host") &&
        s.archived_at == null,
    ),
  );
}

function searchHits(
  project: RemoteProject,
  worktrees: RemoteSession[],
  query: string,
): { projectHit: boolean; sessions: RemoteSession[] } {
  const projectHit = matches(project.name, query);

  return {
    projectHit,
    sessions: worktrees.filter(
      (s) =>
        projectHit || matches(sessionTitle(s), query) || matches(s.branch, query),
    ),
  };
}

/** Whether a search (lower-cased, non-empty) keeps the project in the sidebar. */
export function projectShownInSearch(
  project: RemoteProject,
  sessions: RemoteSession[] | undefined,
  query: string,
): boolean {
  const hits = searchHits(project, listedWorktrees(sessions), query);

  return hits.projectHit || hits.sessions.length > 0;
}

/** A session under its project, with its status, note and right-click menu. */
function SidebarSessionRow({
  agents,
  selected,
  session,
  onOpen,
}: {
  agents: RemoteAgentStatus[];
  selected: boolean;
  session: RemoteSession;
  onOpen: () => void;
}) {
  const activity = sessionActivity(session, agents);
  const triage = useSessionTriageMenu(session);
  const paused = isSessionPaused(session);
  // Setup, a pause or a resume says so in place of the age.
  const quiet = session.status === "ready" && !paused && !session.pause_transition;

  return (
    <>
      <AppSidebarSessionRow
        age={activity.lastActive ? shortAge(activity.lastActive) : undefined}
        busy={activity.busy}
        note={quiet ? undefined : (activity.statusText ?? undefined)}
        paused={paused}
        selected={selected}
        status={activity.showsDot ? activity.tone : undefined}
        subtitle={session.status_note ?? undefined}
        title={sessionTitle(session)}
        tooltip={[
          session.branch,
          activity.statusText,
          paused ? PAUSED_EXPLANATION : null,
          session.status_note,
        ]
          .filter(Boolean)
          .join(" · ")}
        unavailable={session.availability === "unavailable" && !paused}
        muted={session.notifications_muted}
        workflowStatus={setWorkflowStatus(session) ?? undefined}
        onClick={onOpen}
        onContextMenu={triage.onContextMenu}
      />
      {triage.overlay}
    </>
  );
}

export interface ProjectSectionProps {
  go: (to: Screen) => void;
  project: RemoteProject;
  query: string;
  screen: Screen;
  /** Right-click on the header, e.g. Move to Folder. */
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  dragging?: boolean;
  /** A dragged project would land on this edge of it. */
  dropIndicator?: "after" | "before";
}

/** A project's root checkout: the header that opens it, with its branch and sync counts. */
export function ProjectSection({
  go,
  project,
  query,
  screen,
  onContextMenu,
  onDragStart,
  onDragEnd,
  dragging,
  dropIndicator,
}: ProjectSectionProps) {
  const sessions = useProjectsStore((s) => s.sessionsByRepo[project.repo_root]);
  const agents = useProjectsStore((s) => s.agentsByRepo[project.repo_root]);
  const collapsed = useShellPrefs((s) => s.collapsed.includes(project.repo_root));
  const toggleCollapsed = useShellPrefs((s) => s.toggleCollapsed);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const root = sessions?.find(
    (s) => s.kind === "project_root" && !s.cross_project_of,
  );
  const git = useGitStore((s) => (root ? s.gitStatusBySession[root.id] : undefined));
  const loadGitStatus = useGitStore((s) => s.loadGitStatus);
  const ready = root?.status === "ready";
  useEffect(() => {
    if (root && ready) {
      loadGitStatus(root.id).catch(() => {});
    }
  }, [loadGitStatus, ready, root]);

  const current = sessionOfScreen(screen);
  const agentsIn = (session: RemoteSession) =>
    (agents ?? []).filter((a) => a.session_id === session.id);
  const worktrees = listedWorktrees(sessions);
  const searching = query.length > 0;
  const hits = searching ? searchHits(project, worktrees, query) : null;
  const shown = hits
    ? hits.sessions
    : collapsed
      ? worktrees.filter((s) => s.id === current)
      : worktrees;
  if (hits && !hits.projectHit && shown.length === 0) {
    return null;
  }
  const rootActivity = root ? sessionActivity(root, agentsIn(root)) : null;
  const projectOn =
    (root && current === root.id) ||
    (screen.name === "project" &&
      screen.projectKey === projectKey(project.repo_root));

  return (
    <AppSidebarGroup
      data-drop-project={project.repo_root}
      dropIndicator={dropIndicator}
    >
      <AppSidebarProjectHeader
        ahead={git?.upstream ? git.ahead : 0}
        behind={git?.upstream ? git.behind : 0}
        branch={git?.branch ?? root?.branch}
        busy={rootActivity?.busy}
        collapsed={worktrees.length > 0 ? collapsed : null}
        dragging={dragging}
        iconSrc={projectIconSrc(project)}
        muted={project.notifications_muted}
        name={project.name}
        projectKey={project.repo_root}
        selected={projectOn}
        status={rootActivity?.showsDot ? rootActivity.tone : undefined}
        unavailable={root?.availability === "unavailable"}
        onClick={() =>
          go(
            root
              ? { name: "session", sessionId: root.id }
              : projectScreen(project.repo_root),
          )
        }
        onContextMenu={onContextMenu}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onNewSession={
          hasControl ? () => go(projectScreen(project.repo_root)) : undefined
        }
        onToggleCollapsed={() => toggleCollapsed(project.repo_root)}
      />
      {shown.map((session) => (
        <SidebarSessionRow
          key={session.id}
          agents={agentsIn(session)}
          selected={current === session.id}
          session={session}
          onOpen={() => go({ name: "session", sessionId: session.id })}
        />
      ))}
    </AppSidebarGroup>
  );
}
