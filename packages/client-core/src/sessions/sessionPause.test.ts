import { describe, expect, it } from "vitest";
import {
  canPauseSession,
  canResumeSession,
  isSessionOffline,
  isSessionPaused,
  pauseLabel,
} from "./sessionPause";

const worktree = {
  kind: "worktree" as const,
  availability: "available" as const,
};
const paused = {
  ...worktree,
  availability: "unavailable" as const,
  paused_at: 1,
};

describe("sessionPause", () => {
  it("tells a paused session from one on a missing drive", () => {
    expect(isSessionPaused(paused)).toBe(true);
    expect(isSessionOffline(paused)).toBe(false);
    const offline = { ...worktree, availability: "unavailable" as const };
    expect(isSessionPaused(offline)).toBe(false);
    expect(isSessionOffline(offline)).toBe(true);
  });

  it("pauses only an available worktree of its own", () => {
    expect(canPauseSession(worktree)).toBe(true);
    expect(canPauseSession({ ...worktree, kind: "project_root" })).toBe(false);
    expect(canPauseSession({ ...worktree, cross_project_of: "s1" })).toBe(
      false,
    );
    expect(canPauseSession(paused)).toBe(false);
    expect(canPauseSession({ ...worktree, pause_transition: "pausing" })).toBe(
      false,
    );
  });

  it("resumes a paused session not already resuming", () => {
    expect(canResumeSession(paused)).toBe(true);
    expect(canResumeSession({ ...paused, pause_transition: "resuming" })).toBe(
      false,
    );
    expect(canResumeSession(worktree)).toBe(false);
  });

  it("labels each stage", () => {
    expect(pauseLabel(worktree)).toBeNull();
    expect(pauseLabel({ ...worktree, pause_transition: "pausing" })).toBe(
      "Pausing…",
    );
    expect(pauseLabel(paused)).toBe("Paused");
    expect(pauseLabel({ ...paused, pause_transition: "resuming" })).toBe(
      "Resuming…",
    );
  });
});
