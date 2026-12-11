import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import {
  createProjectFolder,
  listProjectFolders,
  moveProjectToFolder,
} from "./projectFolders";
import { reorderProject, reorderProjectFolder } from "./projectOrder";
import { loadPersistedRepoRoots } from "./repoRootsStore";

const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => capture(...args),
}));

let home: string;
const originalHome = process.env.ARGUS_HOME;

function open(...roots: string[]): void {
  appState.repoRoots.clear();
  for (const root of roots) {
    appState.repoRoots.add(root);
  }
}

describe("reorderProject", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    process.env.ARGUS_HOME = home;
    capture.mockClear();
    open("/a", "/b", "/c", "/d");
  });

  afterEach(() => {
    appState.repoRoots.clear();
    process.env.ARGUS_HOME = originalHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("sorts top-level projects and saves the order", () => {
    reorderProject("/c", null, "/a");
    expect([...appState.repoRoots]).toEqual(["/c", "/a", "/b", "/d"]);
    expect(loadPersistedRepoRoots()).toEqual(["/c", "/a", "/b", "/d"]);

    reorderProject("/c", null, null);
    expect([...appState.repoRoots]).toEqual(["/a", "/b", "/d", "/c"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "project_reordered",
      to: "top_level",
    });
  });

  it("sorts within a folder and keeps its members in that order", () => {
    const work = createProjectFolder("Work");
    moveProjectToFolder("/a", work.id);
    moveProjectToFolder("/d", work.id);

    reorderProject("/d", work.id, "/a");
    expect(listProjectFolders()[0].repo_roots).toEqual(["/d", "/a"]);
    expect([...appState.repoRoots]).toEqual(["/d", "/a", "/b", "/c"]);
  });

  it("moves into a folder at the spot it was dropped", () => {
    const work = createProjectFolder("Work");
    moveProjectToFolder("/a", work.id);
    moveProjectToFolder("/b", work.id);

    reorderProject("/d", work.id, "/b");
    expect(listProjectFolders()[0].repo_roots).toEqual(["/a", "/d", "/b"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "project_moved",
      to: "folder",
    });
  });

  it("goes last when the project to go before is in another folder", () => {
    const work = createProjectFolder("Work");
    moveProjectToFolder("/a", work.id);

    reorderProject("/b", work.id, "/c");
    expect(listProjectFolders()[0].repo_roots).toEqual(["/a", "/b"]);
  });

  it("refuses a folder that is gone", () => {
    expect(() => reorderProject("/a", "nope", null)).toThrow();
  });
});

describe("reorderProjectFolder", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    process.env.ARGUS_HOME = home;
    capture.mockClear();
  });

  afterEach(() => {
    process.env.ARGUS_HOME = originalHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  const names = () => listProjectFolders().map((f) => f.name);

  it("moves a folder before another, or last, keeping its members", () => {
    const a = createProjectFolder("A");
    createProjectFolder("B");
    const c = createProjectFolder("C");
    open("/x");
    moveProjectToFolder("/x", c.id);

    reorderProjectFolder(c.id, null, a.id);
    expect(names()).toEqual(["C", "A", "B"]);
    expect(listProjectFolders()[0].repo_roots).toEqual(["/x"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "folder_reordered",
    });

    reorderProjectFolder(c.id, null, null);
    expect(names()).toEqual(["A", "B", "C"]);
    appState.repoRoots.clear();
  });

  it("says nothing when the folder is already there", () => {
    const a = createProjectFolder("A");
    const b = createProjectFolder("B");
    capture.mockClear();
    reorderProjectFolder(a.id, null, b.id);
    expect(names()).toEqual(["A", "B"]);
    expect(capture).not.toHaveBeenCalled();
  });

  it("refuses a folder that is gone", () => {
    expect(() => reorderProjectFolder("nope", null, null)).toThrow();
  });
});
