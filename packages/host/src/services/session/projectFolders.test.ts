import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createProjectFolder,
  deleteProjectFolder,
  forgetProjectInFolders,
  listProjectFolders,
  moveProjectToFolder,
  projectColors,
  projectFolderIndex,
  renameProjectFolder,
  setProjectColor,
  setProjectFolderAppearance,
} from "./projectFolders";
import { loadPersistedRepoRoots, persistRepoRoots } from "./repoRootsStore";

const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => capture(...args),
}));

let home: string;
const originalHome = process.env.ARGUS_HOME;
const file = () => path.join(home, "repo-roots.json");

describe("project folders", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    process.env.ARGUS_HOME = home;
    capture.mockClear();
  });

  afterEach(() => {
    process.env.ARGUS_HOME = originalHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("loads a version 1 file with no folders and keeps its roots", () => {
    fs.writeFileSync(file(), JSON.stringify({ version: 1, roots: ["/a"] }));

    expect(loadPersistedRepoRoots()).toEqual(["/a"]);
    expect(listProjectFolders()).toEqual([]);

    createProjectFolder("Work");
    const saved = JSON.parse(fs.readFileSync(file(), "utf8"));
    expect(saved.version).toBe(2);
    expect(saved.roots).toEqual(["/a"]);
  });

  it("keeps folders when the roots are saved", () => {
    const folder = createProjectFolder("Work");
    persistRepoRoots(["/a", "/b"]);

    expect(listProjectFolders()).toEqual([
      { id: folder.id, name: "Work", repo_roots: [] },
    ]);
  });

  it("creates, renames and deletes a folder", () => {
    const folder = createProjectFolder("  Work ");
    expect(folder.name).toBe("Work");

    renameProjectFolder(folder.id, "Clients");
    expect(listProjectFolders()[0]?.name).toBe("Clients");

    deleteProjectFolder(folder.id);
    expect(listProjectFolders()).toEqual([]);
    expect(capture.mock.calls.map((c) => c[1])).toEqual([
      { action: "created", nested: false },
      { action: "renamed" },
      { action: "deleted", project_bucket: "0", folder_bucket: "0" },
    ]);
  });

  it("rejects a blank name and an unknown folder", () => {
    expect(() => createProjectFolder("  ")).toThrow();
    expect(() => renameProjectFolder("nope", "x")).toThrow();
    expect(() => moveProjectToFolder("/a", "nope")).toThrow();
  });

  it("moves a project between folders and back to the top level", () => {
    persistRepoRoots(["/a", "/b"]);
    const work = createProjectFolder("Work");
    const home2 = createProjectFolder("Home");

    moveProjectToFolder("/a", work.id);
    moveProjectToFolder("/b", work.id);
    expect(projectFolderIndex().get("/a")).toBe(work.id);

    moveProjectToFolder("/a", home2.id);
    expect(listProjectFolders().map((f) => f.repo_roots)).toEqual([
      ["/b"],
      ["/a"],
    ]);

    moveProjectToFolder("/a", null);
    expect(projectFolderIndex().has("/a")).toBe(false);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "project_moved",
      to: "top_level",
    });
  });

  it("deleting a folder never removes its projects", () => {
    persistRepoRoots(["/a", "/b"]);
    const work = createProjectFolder("Work");
    moveProjectToFolder("/a", work.id);

    deleteProjectFolder(work.id);

    expect(loadPersistedRepoRoots()).toEqual(["/a", "/b"]);
    expect(projectFolderIndex().size).toBe(0);
  });

  it("drops a removed project from its folder", () => {
    const work = createProjectFolder("Work");
    moveProjectToFolder("/a", work.id);

    forgetProjectInFolders("/a");

    expect(listProjectFolders()[0]?.repo_roots).toEqual([]);
  });

  it("sets and clears a folder's colour and icon", () => {
    const work = createProjectFolder("Work");

    setProjectFolderAppearance(work.id, "teal", "flask");
    expect(listProjectFolders()[0]).toMatchObject({
      color: "teal",
      icon: "flask",
    });
    expect(capture).toHaveBeenLastCalledWith(
      "project_folder_appearance_changed",
      { changed: "both", color: "teal", icon: "flask" },
    );

    setProjectFolderAppearance(work.id, null, "flask");
    const saved = JSON.parse(fs.readFileSync(file(), "utf8"));
    expect(saved.folders[0].color).toBeUndefined();
    expect(saved.folders[0].icon).toBe("flask");
    expect(capture).toHaveBeenLastCalledWith(
      "project_folder_appearance_changed",
      { changed: "color", color: "none", icon: "flask" },
    );

    capture.mockClear();
    setProjectFolderAppearance(work.id, null, "flask");
    expect(capture).not.toHaveBeenCalled();
  });

  it("drops a colour or icon it doesn't know", () => {
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        roots: ["/a"],
        folders: [
          {
            id: "f",
            name: "W",
            color: "#ff0000",
            icon: "rocket",
            repo_roots: [],
          },
        ],
        colors: { "/a": "mauve" },
      }),
    );

    expect(listProjectFolders()[0]?.color).toBeUndefined();
    expect(listProjectFolders()[0]?.icon).toBeUndefined();
    expect(projectColors()).toEqual({});
  });

  it("keeps a project's colour until it goes back to automatic", () => {
    persistRepoRoots(["/a"]);
    setProjectColor("/a", "violet");
    createProjectFolder("Work");
    persistRepoRoots(["/a", "/b"]);

    expect(projectColors()).toEqual({ "/a": "violet" });
    expect(capture).toHaveBeenCalledWith("project_color_changed", {
      color: "violet",
    });

    setProjectColor("/a", null);
    expect(projectColors()).toEqual({});
    expect(capture).toHaveBeenLastCalledWith("project_color_changed", {
      color: "automatic",
    });
  });

  it("forgets a removed project's colour", () => {
    setProjectColor("/a", "amber");

    forgetProjectInFolders("/a");

    expect(projectColors()).toEqual({});
  });
});
