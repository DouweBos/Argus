import type { Session } from "./models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveAppSettings } from "../appSettings/store";
import {
  loadArgusConfig,
  projectSessionFlags,
  saveProjectConfig,
} from "./argusConfig";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

let home: string;
let repo: string;

function session(kind: Session["kind"]): Session {
  return {
    id: "s1",
    repo_root: repo,
    kind,
    branch: "main",
    path: repo,
    description: "",
    status: "ready",
  } as Session;
}

function flagged(kind: Session["kind"] = "project_root") {
  return projectSessionFlags(repo)(session(kind)).new_agent_workspace;
}

describe("new_agent_workspace", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    vi.stubEnv("ARGUS_HOME", home);
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "argus-repo-"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(repo, { recursive: true, force: true });
  });

  it("starts in the checkout when nothing says otherwise", () => {
    expect(flagged()).toBe("current");
  });

  it("follows the app setting", () => {
    saveAppSettings({ new_agent_workspace: "worktree" });

    expect(flagged()).toBe("worktree");
  });

  it("lets the project's config override the app setting", () => {
    saveAppSettings({ new_agent_workspace: "worktree" });
    saveProjectConfig(repo, { new_agent_workspace: "current" }, [
      "new_agent_workspace",
    ]);

    expect(flagged()).toBe("current");
  });

  it("marks only the project root", () => {
    saveAppSettings({ new_agent_workspace: "worktree" });

    expect(flagged("worktree")).toBeUndefined();
  });

  it("ignores a value it doesn't know", () => {
    fs.writeFileSync(
      path.join(repo, ".argus.json"),
      JSON.stringify({ new_agent_workspace: "somewhere" }),
    );

    expect(loadArgusConfig(repo).new_agent_workspace).toBeNull();
    expect(flagged()).toBe("current");
  });
});
