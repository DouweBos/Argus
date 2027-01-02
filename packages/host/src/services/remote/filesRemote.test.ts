/**
 * The phone's read-only file methods: confined to the session's own worktree
 * (never another registered project; an absolute path only into a scratchpad
 * of the session's own agents), and a search can
 * only be cancelled through the session that started it.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../state", () => ({
  appState: {
    sessions: new Map<string, { path: string }>(),
    repoRoots: new Set<string>(),
    agents: new Map<string, { sessionId: string }>(),
  },
}));
vi.mock("../session/git", () => ({ git: vi.fn(async () => "") }));
const scratch = vi.hoisted(() => ({
  root: "",
  history: [] as { agentId: string; argusSessionId: string }[],
}));
vi.mock("../agent/agentTmp", () => ({ agentTmpRoot: () => scratch.root }));
vi.mock("../agent/chatHistory", () => ({
  loadHistoryIndex: () => scratch.history,
}));

const { appState } = await import("../../state");
const { cancelSessionSearch, readSessionFile, readSessionFileBytes } =
  await import("./filesRemote");
const { startCodeSearch, stopCodeSearches } = await import("../code/search");

let worktree: string;
let project: string;

const tmp = async (prefix: string) =>
  fs.promises.realpath(
    await fs.promises.mkdtemp(path.join(os.tmpdir(), prefix)),
  );

describe("phone file methods", () => {
  beforeEach(async () => {
    worktree = await tmp("argus-files-ws-");
    project = await tmp("argus-files-project-");
    appState.sessions.clear();
    appState.repoRoots.clear();
    appState.sessions.set("s1", { path: worktree } as never);
    appState.sessions.set("s2", { path: project } as never);
    appState.repoRoots.add(project);
    await fs.promises.writeFile(path.join(worktree, "a.ts"), "hello");
    await fs.promises.writeFile(path.join(project, "secret.ts"), "shh");
    await fs.promises.symlink(
      path.join(project, "secret.ts"),
      path.join(worktree, "link.ts"),
    );
  });

  afterEach(async () => {
    stopCodeSearches();
    // A killed rg can take a moment to let go of its cwd on Windows.
    for (const dir of [worktree, project]) {
      await fs.promises.rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 10,
      });
    }
  });

  it("reads a session file", async () => {
    await expect(readSessionFile("s1", "a.ts")).resolves.toMatchObject({
      content: "hello",
      eol: "lf",
    });
  });

  it("refuses absolute paths and other projects, even through a symlink", async () => {
    await expect(
      readSessionFile("s1", path.join(project, "secret.ts")),
    ).rejects.toMatch(/relative/);
    await expect(readSessionFile("s1", "link.ts")).rejects.toMatch(
      /outside this session/,
    );
  });

  it("reads a session file's bytes under the same confinement", async () => {
    await expect(readSessionFileBytes("s1", "a.ts")).resolves.toEqual({
      data: Buffer.from("hello").toString("base64"),
      size: 5,
    });
    await expect(readSessionFileBytes("s1", "link.ts")).rejects.toMatch(
      /outside this session/,
    );
  });

  it("reads a file in the scratchpad of an agent from this session only", async () => {
    scratch.root = await tmp("argus-files-agents-");
    const file = path.join(scratch.root, "agent-1", "scratchpad", "sheet.png");
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, "png");
    appState.sessions.set("s1", {
      path: worktree,
      repo_root: worktree,
    } as never);
    appState.sessions.set("s2", { path: project, repo_root: project } as never);

    appState.agents.set("agent-1", { sessionId: "s1" } as never);
    await expect(readSessionFileBytes("s1", file)).resolves.toEqual({
      data: Buffer.from("png").toString("base64"),
      size: 3,
    });
    await expect(readSessionFileBytes("s2", file)).rejects.toMatch(/relative/);

    // Stopped: known only from the chat history.
    appState.agents.clear();
    await expect(readSessionFileBytes("s1", file)).rejects.toMatch(/relative/);
    scratch.history = [{ agentId: "agent-1", argusSessionId: "s1" }];
    await expect(readSessionFileBytes("s1", file)).resolves.toMatchObject({
      size: 3,
    });

    scratch.history = [];
    await fs.promises.rm(scratch.root, { recursive: true, force: true });
    scratch.root = "";
  });

  it("only cancels a search through its own session", () => {
    startCodeSearch(
      "s1",
      { query: "x", regex: false, caseSensitive: false, wholeWord: false },
      "q1",
    );
    expect(cancelSessionSearch("s2", "q1")).toEqual({ accepted: false });
    expect(cancelSessionSearch("s1", "q1")).toEqual({ accepted: true });
  });
});
