/**
 * Deleting a session moves every runner store keyed by its folder into the
 * archive: the next session in that folder sees none of its chats, while
 * lookups by conversation id still find them.
 */

import type { Session } from "./models";
import {
  claudeProjectSlug,
  findClaudeTranscript,
  latestClaudeSessionId,
  setArchivedTranscriptRoots,
} from "@argus/agent-runner";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("../github/sessionPullRequests", () => ({
  withSessionPullRequest: (s: Session) => s,
  sessionPullRequest: () => null,
  sessionPullRequestMayHaveChanged: vi.fn(),
  sessionPullRequestHeadSha: () => null,
}));

const { deleteSession } = await import("./manager");
const { acquireSlot } = await import("./worktreePool");
const { archivedClaudeProjectRoots, restoreArchivedRollout, rolloutCwd } =
  await import("./runnerArchive");
const { subagentsDir } = await import("../agent/subagentTranscripts");

const CHAT = "11111111-2222-4333-8444-555555555555";
const OTHER_CHAT = "99999999-2222-4333-8444-555555555555";
const THREAD = "0199aaaa-bbbb-7ccc-8ddd-eeeeeeeeeeee";

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function write(file: string, body: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

function json(file: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
}

// Account config dirs share `~/.claude` through file symlinks, which Windows restricts.
describe.skipIf(process.platform === "win32")(
  "runner stores on release",
  { timeout: 30000 },
  () => {
    let tmp: string;
    let home: string;
    let repo: string;
    let root: string;
    let elsewhere: string;
    let accountConfig: string;

    beforeEach(() => {
      tmp = fs.realpathSync(
        fs.mkdtempSync(path.join(os.tmpdir(), "argus-ra-")),
      );
      home = path.join(tmp, "user");
      vi.stubEnv("HOME", home);
      vi.stubEnv("ARGUS_HOME", path.join(tmp, "argus"));
      vi.stubEnv("CODEX_HOME", path.join(home, ".codex"));
      for (const [k, v] of Object.entries({
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.com",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_SYSTEM: "/dev/null",
      })) {
        vi.stubEnv(k, v);
      }
      repo = path.join(tmp, "app");
      fs.mkdirSync(repo, { recursive: true });
      git(repo, ["init", "-q", "-b", "main", "."]);
      write(path.join(repo, "a.txt"), "a");
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "init"]);
      root = path.join(tmp, "argus/worktrees/app-argus-worktrees");
      fs.mkdirSync(root, { recursive: true });
      elsewhere = path.join(tmp, "elsewhere");
      // An account's config dir shares `~/.claude` through symlinks but owns its `.claude.json`.
      accountConfig = path.join(tmp, "argus/claude-accounts/acct/config");
      fs.mkdirSync(path.join(home, ".claude/projects"), { recursive: true });
      write(path.join(home, ".claude/history.jsonl"), "");
      fs.mkdirSync(accountConfig, { recursive: true });
      fs.symlinkSync(
        path.join(home, ".claude/projects"),
        path.join(accountConfig, "projects"),
      );
      fs.symlinkSync(
        path.join(home, ".claude/history.jsonl"),
        path.join(accountConfig, "history.jsonl"),
      );
      setArchivedTranscriptRoots(archivedClaudeProjectRoots);
      appState.sessions.clear();
      appState.agents.clear();
      appState.repoRoots.clear();
      appState.repoRoots.add(repo);
    });

    afterEach(() => {
      setArchivedTranscriptRoots(() => []);
      vi.unstubAllEnvs();
      appState.sessions.clear();
      appState.repoRoots.clear();
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    function seedStores(slot: string): void {
      const projects = path.join(home, ".claude/projects");
      write(
        path.join(projects, claudeProjectSlug(slot), `${CHAT}.jsonl`),
        `${JSON.stringify({ type: "user", cwd: slot, sessionId: CHAT })}\n`,
      );
      write(
        path.join(
          projects,
          claudeProjectSlug(slot),
          CHAT,
          "subagents",
          "agent-a.jsonl",
        ),
        "{}\n",
      );
      write(
        path.join(
          projects,
          claudeProjectSlug(elsewhere),
          `${OTHER_CHAT}.jsonl`,
        ),
        "{}\n",
      );
      write(
        path.join(home, ".claude/history.jsonl"),
        [
          JSON.stringify({ display: "secret prompt", project: slot }),
          JSON.stringify({ display: "keep me", project: elsewhere }),
        ].join("\n") + "\n",
      );
      const projectsJson = {
        [slot]: { allowedTools: ["Bash(rm:*)"], hasTrustDialogAccepted: true },
        [elsewhere]: { allowedTools: [] },
      };
      write(
        path.join(home, ".claude.json"),
        JSON.stringify({ userID: "u", projects: projectsJson }),
      );
      write(
        path.join(accountConfig, ".claude.json"),
        JSON.stringify({ projects: projectsJson }),
      );
      const rollout = path.join(
        home,
        ".codex/sessions/2026/12/04",
        `rollout-2026-12-04T10-00-00-${THREAD}.jsonl`,
      );
      write(
        rollout,
        `${JSON.stringify({ type: "session_meta", payload: { id: THREAD, cwd: slot } })}\n{"type":"turn"}\n`,
      );
      write(
        path.join(home, ".codex/sessions/2026/12/04/rollout-other.jsonl"),
        `${JSON.stringify({ type: "session_meta", payload: { cwd: elsewhere } })}\n`,
      );
    }

    async function heldSession(id: string, branch: string): Promise<string> {
      const slot = await acquireSlot(
        repo,
        root,
        { create: branch, start: "HEAD" },
        new Set(),
      );
      appState.sessions.set(id, {
        id,
        kind: "worktree",
        branch,
        display_name: null,
        description: "",
        path: slot,
        repo_root: repo,
        status: "ready",
        base_branch: "main",
      });

      return slot;
    }

    it("moves every path-keyed store out of the next session's reach", async () => {
      const slot = await heldSession("old", "feat/old");
      seedStores(slot);

      await deleteSession("old", false, { skipTeardown: true });
      await vi.waitFor(() => expect(appState.sessions.has("old")).toBe(false), {
        timeout: 15000,
      });

      // The next session in the same folder starts with nothing.
      const next = await heldSession("new", "feat/new");
      expect(next).toBe(slot);
      expect(latestClaudeSessionId(slot)).toBeNull();
      const history = fs.readFileSync(
        path.join(home, ".claude/history.jsonl"),
        "utf8",
      );
      expect(history).not.toContain("secret prompt");
      expect(history).toContain("keep me");
      for (const file of [
        path.join(home, ".claude.json"),
        path.join(accountConfig, ".claude.json"),
      ]) {
        const projects = json(file).projects as Record<string, unknown>;
        expect(Object.keys(projects)).toEqual([elsewhere]);
      }
      expect(json(path.join(home, ".claude.json")).userID).toBe("u");
      expect(
        fs.readdirSync(path.join(home, ".codex/sessions/2026/12/04")),
      ).toEqual(["rollout-other.jsonl"]);
      expect(
        fs.existsSync(
          path.join(
            home,
            ".claude/projects",
            claudeProjectSlug(elsewhere),
            `${OTHER_CHAT}.jsonl`,
          ),
        ),
      ).toBe(true);

      // The old session's chats are archived under it and still found by id.
      const archive = path.join(tmp, "argus/runner-archive/old");
      expect(json(path.join(archive, "owner.json")).branch).toBe("feat/old");
      expect(
        fs.readFileSync(path.join(archive, "claude/history.jsonl"), "utf8"),
      ).toContain("secret prompt");
      expect(findClaudeTranscript(slot, CHAT)).toBe(
        path.join(
          archive,
          "claude/projects",
          claudeProjectSlug(slot),
          `${CHAT}.jsonl`,
        ),
      );
      expect(subagentsDir(slot, CHAT)).toBe(
        path.join(
          archive,
          "claude/projects",
          claudeProjectSlug(slot),
          CHAT,
          "subagents",
        ),
      );

      // Resuming the Codex thread brings it back for the resuming session only.
      restoreArchivedRollout(THREAD, elsewhere);
      const restored = path.join(
        home,
        ".codex/sessions/2026/12/04",
        `rollout-2026-12-04T10-00-00-${THREAD}.jsonl`,
      );
      expect(rolloutCwd(restored)).toBe(elsewhere);
    });

    it("sweeps chats a crash left behind before a folder is reused", async () => {
      const slot = await heldSession("old", "feat/old");
      await deleteSession("old", false, { skipTeardown: true });
      await vi.waitFor(() => expect(appState.sessions.has("old")).toBe(false), {
        timeout: 15000,
      });
      // A dying CLI wrote one more line after the archive ran.
      write(
        path.join(
          home,
          ".claude/projects",
          claudeProjectSlug(slot),
          `${CHAT}.jsonl`,
        ),
        "{}\n",
      );

      await heldSession("new", "feat/new");
      expect(latestClaudeSessionId(slot)).toBeNull();
      expect(findClaudeTranscript(slot, CHAT)).toContain(
        `${path.sep}runner-archive${path.sep}orphaned-`,
      );
    });
  },
);
