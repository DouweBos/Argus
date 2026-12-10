/**
 * Mute a session's or a project's banners, sounds and pushes. Optimistic like
 * a project's colour: the row shows it at once, the host's refetch settles it.
 * The host captures the telemetry.
 */

import type { RemoteSession } from "../lib/protocol";
import { request } from "../lib/request";
import { currentTransport } from "./connection";
import { receiveProjectsChanged, useProjectsStore } from "./projects";

function connected() {
  const t = currentTransport();
  if (!t) {
    throw new Error("not connected");
  }

  return t;
}

export async function setProjectMuted(
  repoRoot: string,
  muted: boolean,
): Promise<void> {
  const t = connected();
  useProjectsStore.setState((s) => ({
    projects: s.projects.map((p) =>
      p.repo_root === repoRoot ? { ...p, notifications_muted: muted } : p,
    ),
  }));
  try {
    await request(t, "projects.set_muted", { repo_root: repoRoot, muted });
  } finally {
    receiveProjectsChanged();
  }
}

export async function setSessionMuted(
  session: RemoteSession,
  muted: boolean,
): Promise<void> {
  const t = connected();
  const repo = session.repo_root;
  useProjectsStore.setState((s) => {
    const list = s.sessionsByRepo[repo];

    return list
      ? {
          sessionsByRepo: {
            ...s.sessionsByRepo,
            [repo]: list.map((x) =>
              x.id === session.id ? { ...x, notifications_muted: muted } : x,
            ),
          },
        }
      : {};
  });
  try {
    await request(t, "sessions.set_muted", { session_id: session.id, muted });
  } finally {
    useProjectsStore
      .getState()
      .loadSessions(repo)
      .catch(() => {});
  }
}
