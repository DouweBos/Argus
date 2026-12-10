/**
 * Sessions and projects whose notifications are muted, kept by the host so
 * every client sees and changes the same setting. Muting silences banners,
 * their sound and pushes; the session still turns unread.
 */

import fs from "node:fs";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";
import { capture as telemetryCapture } from "../telemetry/telemetry";

const SCHEMA_VERSION = 1;

interface MutesFile {
  version: number;
  /** Session ids. */
  sessions: string[];
  /** Repo roots. */
  projects: string[];
}

let cached: { sessions: Set<string>; projects: Set<string> } | null = null;

function filePath(): string {
  return path.join(argusHomeDir(), "notification-mutes.json");
}

function load(): { sessions: Set<string>; projects: Set<string> } {
  if (cached) {
    return cached;
  }
  cached = { sessions: new Set(), projects: new Set() };
  let raw: string;
  try {
    raw = fs.readFileSync(filePath(), "utf8");
  } catch {
    return cached;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MutesFile>;
    if (parsed.version === SCHEMA_VERSION) {
      cached.sessions = new Set(parsed.sessions ?? []);
      cached.projects = new Set(parsed.projects ?? []);
    }
  } catch (e) {
    warn("Failed to parse notification-mutes.json:", e);
  }

  return cached;
}

function persist(): void {
  const { sessions, projects } = load();
  const file: MutesFile = {
    version: SCHEMA_VERSION,
    sessions: [...sessions].sort(),
    projects: [...projects].sort(),
  };
  const target = filePath();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(file, null, 2), "utf8");
    fs.renameSync(tmp, target);
  } catch (e) {
    warn("Failed to write notification-mutes.json:", e);
  }
}

export function isSessionMuted(sessionId: string): boolean {
  return load().sessions.has(sessionId);
}

export function isProjectMuted(repoRoot: string): boolean {
  return load().projects.has(repoRoot);
}

/** Whether a notification about this session stays quiet: it or its project is muted. */
export function isNotificationMuted(sessionId: string | null): boolean {
  if (!sessionId) {
    return false;
  }
  if (isSessionMuted(sessionId)) {
    return true;
  }
  const repoRoot = appState.sessions.get(sessionId)?.repo_root;

  return repoRoot ? isProjectMuted(repoRoot) : false;
}

export function setSessionMuted(sessionId: string, muted: boolean): void {
  if (!appState.sessions.has(sessionId)) {
    throw `Session not found: ${sessionId}`;
  }
  const { sessions } = load();
  if (sessions.has(sessionId) === muted) {
    return;
  }
  if (muted) {
    sessions.add(sessionId);
  } else {
    sessions.delete(sessionId);
  }
  persist();
  emitHostEvent("session:updated", {
    id: sessionId,
    notifications_muted: muted,
  });
  telemetryCapture("notifications_muted", { scope: "session", muted });
}

export function setProjectMuted(repoRoot: string, muted: boolean): void {
  const { projects } = load();
  if (projects.has(repoRoot) === muted) {
    return;
  }
  if (muted) {
    projects.add(repoRoot);
  } else {
    projects.delete(repoRoot);
  }
  persist();
  emitHostEvent("project:folders");
  telemetryCapture("notifications_muted", { scope: "project", muted });
}

/** A session or project went away: its mute goes with it, quietly. */
export function forgetMute(kind: "project" | "session", id: string): void {
  const set = kind === "session" ? load().sessions : load().projects;
  if (set.delete(id)) {
    persist();
  }
}

/** Tests only: read the file again on next use. */
export function resetMutesForTests(): void {
  cached = null;
}
