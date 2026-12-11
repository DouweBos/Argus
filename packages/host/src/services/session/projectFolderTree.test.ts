import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { withAncestors } from "./projectFolderTree";
import {
  createProjectFolder,
  deleteProjectFolder,
  listProjectFolders,
  moveProjectToFolder,
} from "./projectFolders";
import { reorderProjectFolder } from "./projectOrder";

const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => capture(...args),
}));

let home: string;
const originalHome = process.env.ARGUS_HOME;
const file = () => path.join(home, "repo-roots.json");

/** name → parent name, in saved order. */
function tree(): [string, string | null][] {
  const folders = listProjectFolders();
  const name = (id?: string | null) =>
    folders.find((f) => f.id === id)?.name ?? null;

  return folders.map((f) => [f.name, name(f.parent_id)]);
}

function children(parent: string | null): string[] {
  const folders = listProjectFolders();
  const id = folders.find((f) => f.name === parent)?.id ?? null;

  return folders.filter((f) => (f.parent_id ?? null) === id).map((f) => f.name);
}

describe("nested project folders", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-home-"));
    process.env.ARGUS_HOME = home;
    capture.mockClear();
    appState.repoRoots.clear();
  });

  afterEach(() => {
    appState.repoRoots.clear();
    process.env.ARGUS_HOME = originalHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("loads folders saved before nesting at the top level", () => {
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        roots: ["/a"],
        folders: [{ id: "w", name: "Work", repo_roots: ["/a"] }],
      }),
    );
    expect(tree()).toEqual([["Work", null]]);
  });

  it("drops unknown parents and breaks cycles in a hand-edited file", () => {
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        roots: [],
        folders: [
          { id: "a", name: "A", parent_id: "b", repo_roots: [] },
          { id: "b", name: "B", parent_id: "a", repo_roots: [] },
          { id: "c", name: "C", parent_id: "gone", repo_roots: [] },
        ],
      }),
    );
    expect(tree()).toEqual([
      ["A", null],
      ["B", "A"],
      ["C", null],
    ]);
  });

  it("creates a folder inside a folder", () => {
    const work = createProjectFolder("Work");
    createProjectFolder("Clients", work.id);
    expect(tree()).toEqual([
      ["Work", null],
      ["Clients", "Work"],
    ]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "created",
      nested: true,
    });
    expect(() => createProjectFolder("X", "nope")).toThrow();
  });

  it("caps nesting at four levels", () => {
    const a = createProjectFolder("A");
    const b = createProjectFolder("B", a.id);
    const c = createProjectFolder("C", b.id);
    const d = createProjectFolder("D", c.id);
    expect(() => createProjectFolder("E", d.id)).toThrow(/4 deep/);

    // A two-level folder can't go under the third level.
    const x = createProjectFolder("X");
    createProjectFolder("Y", x.id);
    expect(() => reorderProjectFolder(x.id, c.id, null)).toThrow(/4 deep/);
    reorderProjectFolder(x.id, b.id, null);
    expect(children("B")).toEqual(["C", "X"]);
  });

  it("refuses to put a folder inside itself or its own subfolder", () => {
    const a = createProjectFolder("A");
    const b = createProjectFolder("B", a.id);
    expect(() => reorderProjectFolder(a.id, a.id, null)).toThrow(/itself/);
    expect(() => reorderProjectFolder(a.id, b.id, null)).toThrow(/itself/);
  });

  it("moves a folder into another, before a sibling, and back out", () => {
    const a = createProjectFolder("A");
    const b = createProjectFolder("B");
    createProjectFolder("A1", a.id);
    const a2 = createProjectFolder("A2", a.id);

    reorderProjectFolder(b.id, a.id, a2.id);
    expect(children("A")).toEqual(["A1", "B", "A2"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "folder_moved",
      to: "folder",
    });

    // A sibling of another parent counts as unknown: last.
    reorderProjectFolder(a2.id, null, a2.id);
    expect(children(null)).toEqual(["A", "A2"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "folder_moved",
      to: "top_level",
    });
  });

  it("moves a deleted folder's subfolders and projects up into its place", () => {
    appState.repoRoots.add("/p");
    appState.repoRoots.add("/q");
    const top = createProjectFolder("Top");
    const first = createProjectFolder("First", top.id);
    const mid = createProjectFolder("Mid", top.id);
    createProjectFolder("Last", top.id);
    createProjectFolder("Inner1", mid.id);
    createProjectFolder("Inner2", mid.id);
    moveProjectToFolder("/p", first.id);
    moveProjectToFolder("/q", mid.id);

    deleteProjectFolder(mid.id);
    expect(children("Top")).toEqual(["First", "Inner1", "Inner2", "Last"]);
    expect(
      listProjectFolders().find((f) => f.id === top.id)?.repo_roots,
    ).toEqual(["/q"]);
    expect(capture).toHaveBeenLastCalledWith("project_folder_action", {
      action: "deleted",
      project_bucket: "1",
      folder_bucket: "2-5",
    });

    deleteProjectFolder(top.id);
    expect(children(null)).toEqual(["First", "Inner1", "Inner2", "Last"]);
  });

  it("keeps the ancestors of the folders a scoped grant can see", () => {
    const folders = [
      { id: "a", parent_id: null },
      { id: "b", parent_id: "a" },
      { id: "c", parent_id: "b" },
      { id: "d", parent_id: null },
    ];
    expect([...withAncestors(folders, new Set(["c"]))].sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});
