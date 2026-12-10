import type { Session } from "./models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";
import {
  isRepoConfigMigrated,
  loadHostArgusConfig,
  saveHostArgusConfig,
  saveUserProjectSettings,
} from "../userProjectSettings/store";
import {
  exportProjectConfig,
  getProjectConfig,
  importProjectConfig,
  loadArgusConfig,
  saveProjectConfig,
} from "./argusConfig";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

let home: string;
let repo: string;

function writeJson(file: string, value: unknown) {
  fs.writeFileSync(file, JSON.stringify(value));
}

function store(dir: string, config: Record<string, unknown>) {
  return saveProjectConfig(dir, config);
}

describe("project config", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "argus-repo-"));
    vi.stubEnv("ARGUS_HOME", home);
    vi.mocked(capture).mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    appState.sessions.clear();
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(repo, { recursive: true, force: true });
  });

  describe("loadArgusConfig", () => {
    it("reads the stored config", () => {
      store(repo, { browser_url: "http://localhost:3000" });
      expect(loadArgusConfig(repo).browser_url).toBe("http://localhost:3000");
    });

    it("stores exactly what it's given", () => {
      store(repo, { browser_url: "http://a", single_runtime: true });
      const result = store(repo, {
        run: [{ title: "Dev", command: "pnpm dev" }],
      });

      expect(loadHostArgusConfig(repo)).toEqual({
        run: [{ title: "Dev", command: "pnpm dev" }],
      });
      expect(result.config).toEqual({
        run: [{ title: "Dev", command: "pnpm dev", restartOnRerun: false }],
      });
    });

    it("reports a project default account being set and cleared", () => {
      store(repo, { claude_account_id: "work" });
      store(repo, { claude_account_id: "work", browser_url: "http://a" });
      store(repo, {});

      expect(vi.mocked(capture).mock.calls).toEqual([
        ["project_default_account_changed", { action: "set" }],
        ["project_default_account_changed", { action: "cleared" }],
      ]);
      expect(loadArgusConfig(repo).claude_account_id).toBeNull();
    });

    it("gives a worktree its project's stored config", () => {
      const worktree = fs.mkdtempSync(path.join(os.tmpdir(), "argus-wt-"));
      appState.sessions.set("s1", {
        path: worktree,
        repo_root: repo,
      } as Session);
      writeJson(path.join(worktree, ".argus.json"), {
        browser_url: "http://wt",
      });
      store(repo, { browser_url: "http://mac" });

      expect(loadArgusConfig(worktree).browser_url).toBe("http://mac");
      fs.rmSync(worktree, { recursive: true, force: true });
    });

    it("keeps keys Argus doesn't know through a round trip", () => {
      store(repo, { custom: 1, run: [] });

      expect(getProjectConfig(repo).config).toMatchObject({ custom: 1 });
    });
  });

  describe("checked-in .argus.json migration", () => {
    it("imports the repo file once into an empty store", () => {
      writeJson(path.join(repo, ".argus.json"), {
        browser_url: "http://repo",
        $schema: "x",
      });

      expect(loadArgusConfig(repo).browser_url).toBe("http://repo");
      expect(loadHostArgusConfig(repo)).toEqual({
        browser_url: "http://repo",
        $schema: "x",
      });
      expect(isRepoConfigMigrated(repo)).toBe(true);
      expect(capture).toHaveBeenCalledWith("project_config_repo_migrated", {
        success: true,
        had_stored: false,
      });
      expect(fs.existsSync(path.join(repo, ".argus.json"))).toBe(true);
    });

    it("layers it under what is already stored, stored keys winning", () => {
      saveHostArgusConfig(repo, {
        browser_url: "http://mac",
        terminals: [{ name: "Db", dir: "db" }],
        custom: 1,
      });
      writeJson(path.join(repo, ".argus.json"), {
        browser_url: "http://repo",
        protected_branches: ["main"],
        terminals: [{ name: "Db", dir: "db" }],
      });

      const config = loadArgusConfig(repo);
      expect(config.browser_url).toBe("http://mac");
      expect(config.protected_branches).toEqual(["main"]);
      expect(config.terminals).toEqual([{ name: "Db", dir: "db" }]);
      expect(getProjectConfig(repo).config).toMatchObject({ custom: 1 });
      expect(capture).toHaveBeenCalledWith("project_config_repo_migrated", {
        success: true,
        had_stored: true,
      });
    });

    it("never reads the repo file again", () => {
      writeJson(path.join(repo, ".argus.json"), { browser_url: "http://a" });
      loadArgusConfig(repo);

      writeJson(path.join(repo, ".argus.json"), { browser_url: "http://b" });
      expect(loadArgusConfig(repo).browser_url).toBe("http://a");

      store(repo, {});
      expect(loadArgusConfig(repo).browser_url).toBeNull();
      expect(capture).toHaveBeenCalledTimes(1);
    });

    it("imports a local file and the repo file together, local winning", () => {
      writeJson(path.join(repo, ".argus.json"), {
        browser_url: "http://repo",
        single_runtime: true,
      });
      writeJson(path.join(repo, ".argus.local.json"), {
        browser_url: "http://local",
      });

      const config = loadArgusConfig(repo);
      expect(config.browser_url).toBe("http://local");
      expect(config.single_runtime).toBe(true);
    });

    it("skips an invalid repo file and doesn't try again", () => {
      store(repo, { browser_url: "http://keep" });
      writeJson(path.join(repo, ".argus.json"), { run: "pnpm start" });

      expect(loadArgusConfig(repo).browser_url).toBe("http://keep");
      expect(loadHostArgusConfig(repo)).toEqual({ browser_url: "http://keep" });
      expect(isRepoConfigMigrated(repo)).toBe(true);
      expect(capture).toHaveBeenCalledWith("project_config_repo_migrated", {
        success: false,
        had_stored: true,
      });
    });

    it("keeps the mark through a save of personal project settings", () => {
      writeJson(path.join(repo, ".argus.json"), { browser_url: "http://a" });
      loadArgusConfig(repo);
      saveUserProjectSettings(repo, { branch_prefix: "me/" });

      expect(isRepoConfigMigrated(repo)).toBe(true);
    });
  });

  describe(".argus.local.json migration", () => {
    it("imports the local file once, then ignores it", () => {
      writeJson(path.join(repo, ".argus.json"), { browser_url: "http://repo" });
      writeJson(path.join(repo, ".argus.local.json"), {
        browser_url: "http://local",
      });

      expect(loadArgusConfig(repo).browser_url).toBe("http://local");
      expect(loadHostArgusConfig(repo)).toEqual({
        browser_url: "http://local",
      });

      writeJson(path.join(repo, ".argus.local.json"), {
        browser_url: "http://changed",
      });
      expect(loadArgusConfig(repo).browser_url).toBe("http://local");
    });

    it("doesn't import over a config already stored", () => {
      store(repo, { browser_url: "http://mac" });
      writeJson(path.join(repo, ".argus.local.json"), {
        browser_url: "http://local",
      });

      expect(loadArgusConfig(repo).browser_url).toBe("http://mac");
    });

    it("skips an invalid local file without storing anything", () => {
      fs.writeFileSync(path.join(repo, ".argus.local.json"), "{ nope");

      expect(loadArgusConfig(repo).browser_url).toBeNull();
      expect(loadHostArgusConfig(repo)).toBeUndefined();
    });
  });

  describe("export / import", () => {
    it("exports the stored config as argus.json text", () => {
      store(repo, { protected_branches: ["main"], browser_url: "http://mac" });

      const exported = JSON.parse(exportProjectConfig(repo)) as Record<
        string,
        unknown
      >;
      expect(exported).toEqual({
        protected_branches: ["main"],
        browser_url: "http://mac",
      });
    });

    it("round-trips an export through import", () => {
      store(repo, {
        setup: { copy: [{ path: "node_modules", exclude: ["*.log"] }] },
        run: [{ title: "Dev", command: "pnpm dev", restartOnRerun: true }],
        workspace_env: [
          { name: "PORT", base_value: 3000, range: 100, strategy: "hash" },
        ],
        llm: { runner: "claude-code" },
      });
      const before = loadArgusConfig(repo);
      importProjectConfig(repo, exportProjectConfig(repo));

      expect(loadArgusConfig(repo)).toEqual(before);
    });

    it("replaces the stored config", () => {
      store(repo, {
        browser_url: "http://old",
        single_runtime: true,
      });
      importProjectConfig(repo, JSON.stringify({ browser_url: "http://new" }));

      expect(loadHostArgusConfig(repo)).toEqual({ browser_url: "http://new" });
    });

    it("rejects invalid JSON", () => {
      expect(() => importProjectConfig(repo, "{ nope")).toThrow(
        /Not a valid argus\.json/,
      );
    });

    it("rejects JSON that isn't an object", () => {
      expect(() => importProjectConfig(repo, "[1, 2]")).toThrow(
        /Not a valid argus\.json: expected a JSON object/,
      );
    });

    it("rejects a config the normalizer refuses, leaving the store alone", () => {
      store(repo, { browser_url: "http://keep" });

      expect(() =>
        importProjectConfig(repo, JSON.stringify({ run: [{ title: "" }] })),
      ).toThrow(/Invalid project config: run\[0\]\.title/);
      expect(loadHostArgusConfig(repo)).toEqual({ browser_url: "http://keep" });
    });
  });
});
