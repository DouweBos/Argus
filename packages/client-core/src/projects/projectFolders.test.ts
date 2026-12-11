import { describe, expect, it } from "vitest";
import {
  canNestFolder,
  flattenFolders,
  folderDepth,
  folderParents,
  projectFolderTree,
  reorderFolders,
  withoutFolder,
} from "./projectFolders";

const project = (name: string, folder_id?: string | null) => ({
  name,
  folder_id,
});
const folder = (id: string, parent_id?: string | null) => ({ id, parent_id });
const names = (list: { name: string }[]) => list.map((p) => p.name);
const ids = (list: { id: string }[] | null) => list?.map((f) => f.id);

describe("projectFolderTree", () => {
  const folders = [folder("f2"), folder("f1"), folder("f3", "f1")];
  const projects = [
    project("a", "f1"),
    project("b"),
    project("c", "f2"),
    project("d", null),
    project("e", "f3"),
  ];

  it("nests subfolders, each level in the host's order, then the top level", () => {
    const tree = projectFolderTree(projects, folders);

    expect(tree.folders.map((n) => n.folder.id)).toEqual(["f2", "f1"]);
    expect(names(tree.folders[0].projects)).toEqual(["c"]);
    const f1 = tree.folders[1];
    expect(names(f1.projects)).toEqual(["a"]);
    expect(f1.folders.map((n) => [n.folder.id, n.depth])).toEqual([["f3", 2]]);
    expect(names(f1.folders[0].projects)).toEqual(["e"]);
    expect(f1.total).toBe(2);
    expect(names(tree.topLevel)).toEqual(["b", "d"]);
  });

  it("keeps empty folders when nothing narrows the list", () => {
    const tree = projectFolderTree([], [folder("f1"), folder("f2", "f1")]);

    expect(tree.folders[0].folders[0].folder.id).toBe("f2");
  });

  it("puts a project naming an unknown folder at the top level", () => {
    expect(
      names(projectFolderTree([project("a", "gone")], folders).topLevel),
    ).toEqual(["a"]);
  });

  it("treats a host without folders as all top level", () => {
    const tree = projectFolderTree(projects, undefined);

    expect(tree.folders).toEqual([]);
    expect(names(tree.topLevel)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("shows a folder while filtering when anything in its subtree matches", () => {
    const tree = projectFolderTree(projects, folders, {
      visible: (p) => p.name === "e" || p.name === "b",
    });

    expect(tree.folders.map((n) => n.folder.id)).toEqual(["f1"]);
    expect(tree.folders[0].projects).toEqual([]);
    expect(tree.folders[0].folders[0].folder.id).toBe("f3");
    expect(names(tree.topLevel)).toEqual(["b"]);
  });

  it("puts folders with an unknown parent or a cycle at the top level", () => {
    const tree = projectFolderTree(
      [],
      [folder("a", "b"), folder("b", "a"), folder("c", "gone")],
    );

    expect(tree.folders.map((n) => n.folder.id)).toEqual(["a", "c"]);
    expect(tree.folders[0].folders.map((n) => n.folder.id)).toEqual(["b"]);
    expect(folderParents([folder("x", "x")]).get("x")).toBeNull();
  });
});

describe("canNestFolder", () => {
  // a > b > c > d: four deep, the most there may be.
  const deep = [
    folder("a"),
    folder("b", "a"),
    folder("c", "b"),
    folder("d", "c"),
    folder("e"),
  ];

  it("refuses a folder inside itself or its subfolders", () => {
    expect(canNestFolder(deep, "b", "b")).toBe(false);
    expect(canNestFolder(deep, "a", "c")).toBe(false);
    expect(canNestFolder(deep, "e", "a")).toBe(true);
  });

  it("refuses nesting past the deepest level, counting the moving subtree", () => {
    expect(folderDepth(deep, "d")).toBe(4);
    expect(canNestFolder(deep, null, "d")).toBe(false);
    expect(canNestFolder(deep, null, "c")).toBe(true);
    expect(canNestFolder(deep, "e", "d")).toBe(false);
    expect(canNestFolder(deep, "c", "e")).toBe(true);
    expect(canNestFolder(deep, "b", "e")).toBe(true);
    expect(canNestFolder(deep, "a", "e")).toBe(false);
  });

  it("always allows the top level, and never an unknown parent", () => {
    expect(canNestFolder(deep, "d", null)).toBe(true);
    expect(canNestFolder(deep, "e", "gone")).toBe(false);
  });
});

describe("reorderFolders", () => {
  const folders = [
    folder("a"),
    folder("b"),
    folder("c", "a"),
    folder("d", "a"),
  ];

  it("moves a folder before a sibling, or last, under a parent", () => {
    expect(ids(reorderFolders(folders, "d", "a", "c"))).toEqual([
      "a",
      "b",
      "d",
      "c",
    ]);
    expect(reorderFolders(folders, "b", "a", null)?.at(-1)).toEqual(
      folder("b", "a"),
    );
    expect(ids(reorderFolders(folders, "c", null, "a"))).toEqual([
      "c",
      "a",
      "b",
      "d",
    ]);
  });

  it("treats a `before` outside the parent as last", () => {
    expect(reorderFolders(folders, "b", "a", "a")?.at(-1)?.id).toBe("b");
  });

  it("is null when nothing would change", () => {
    expect(reorderFolders(folders, "a", null, "b")).toBeNull();
    expect(reorderFolders(folders, "b", null, null)).toBeNull();
    expect(reorderFolders(folders, "d", "a", null)).toBeNull();
    expect(reorderFolders(folders, "gone", null, null)).toBeNull();
  });
});

describe("withoutFolder", () => {
  it("moves its subfolders up into its place", () => {
    const folders = [
      folder("a"),
      folder("b", "a"),
      folder("x", "b"),
      folder("y", "b"),
      folder("c", "a"),
    ];
    const next = withoutFolder(folders, "b");

    expect(ids(next)).toEqual(["a", "x", "y", "c"]);
    expect(next[1].parent_id).toBe("a");
    expect(withoutFolder([folder("a"), folder("b", "a")], "a")).toEqual([
      folder("b", null),
    ]);
  });
});

describe("flattenFolders", () => {
  it("lists every folder depth-first with its depth", () => {
    const flat = flattenFolders([folder("a"), folder("b"), folder("c", "a")]);

    expect(flat.map((f) => [f.folder.id, f.depth])).toEqual([
      ["a", 1],
      ["c", 2],
      ["b", 1],
    ]);
  });
});
