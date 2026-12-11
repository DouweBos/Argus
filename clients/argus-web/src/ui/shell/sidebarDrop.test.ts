import { describe, expect, it } from "vitest";
import {
  type DropGroup,
  folderHeaderDropAt,
  folderIntoDropAt,
  projectDropAt,
  topLevelFolderDropAt,
} from "./sidebarDrop";

/** Three 40px projects with 10px between them, from y = 100. */
const groups: DropGroup[] = ["a", "b", "c"].map((name, i) => ({
  repoRoot: `/src/${name}`,
  top: 100 + i * 50,
  bottom: 140 + i * 50,
}));
const outside = { repoRoot: "/src/x", folderId: "other" };

describe("projectDropAt", () => {
  it("inserts before the project whose upper half the pointer is over", () => {
    expect(
      projectDropAt({ folderId: null, groups, y: 155, dragging: outside }),
    ).toEqual({
      kind: "project",
      folderId: null,
      before: "/src/b",
      line: { repoRoot: "/src/b", edge: "before" },
    });
  });

  it("puts it last below the last project's middle", () => {
    expect(
      projectDropAt({ folderId: "f1", groups, y: 230, dragging: outside }),
    ).toEqual({
      kind: "project",
      folderId: "f1",
      before: null,
      line: { repoRoot: "/src/c", edge: "after" },
    });
  });

  it("moves into a folder above its projects, but not into its own", () => {
    expect(
      projectDropAt({ folderId: "f1", groups, y: 90, dragging: outside }),
    ).toEqual({ kind: "into", folderId: "f1" });
    expect(
      projectDropAt({
        folderId: "f1",
        groups,
        y: 90,
        dragging: { repoRoot: "/src/a", folderId: "f1" },
      }),
    ).toBeNull();
  });

  it("offers nothing right beside the dragged project itself", () => {
    const b = { repoRoot: "/src/b", folderId: null };
    expect(
      projectDropAt({ folderId: null, groups, y: 155, dragging: b }),
    ).toBeNull();
    expect(
      projectDropAt({ folderId: null, groups, y: 185, dragging: b }),
    ).toBeNull();
    expect(
      projectDropAt({ folderId: null, groups, y: 105, dragging: b }),
    ).toMatchObject({ before: "/src/a" });
  });

  it("drops onto an empty top level with no line", () => {
    expect(
      projectDropAt({ folderId: null, groups: [], y: 10, dragging: outside }),
    ).toEqual({ kind: "project", folderId: null, before: null, line: null });
  });
});

// f1 > f2 > f3 > f4 is as deep as folders go; f5 and f6 sit beside f1.
const folders = [
  { id: "f1" },
  { id: "f2", parent_id: "f1" },
  { id: "f3", parent_id: "f2" },
  { id: "f4", parent_id: "f3" },
  { id: "f5" },
  { id: "f6" },
];
/** A 30px header from y = 100: edges up to 109 and from 121. */
const header = (folderId: string, y: number, id: string) =>
  folderHeaderDropAt({
    folders,
    folderId,
    top: 100,
    bottom: 130,
    y,
    dragging: { kind: "folder", id },
  });

describe("folderHeaderDropAt", () => {
  it("takes a project in anywhere on the header, unless it's already there", () => {
    const project = (folderId: string | null) =>
      folderHeaderDropAt({
        folders,
        folderId: "f5",
        top: 100,
        bottom: 130,
        y: 101,
        dragging: { kind: "project", repoRoot: "/src/a", folderId },
      });
    expect(project(null)).toEqual({ kind: "into", folderId: "f5" });
    expect(project("f5")).toBeNull();
  });

  it("nests a folder through the middle, and sorts it at the edges", () => {
    expect(header("f5", 115, "f6")).toEqual({ kind: "into", folderId: "f5" });
    expect(header("f5", 102, "f6")).toEqual({
      kind: "folder",
      parentId: null,
      before: "f5",
      line: { folderId: "f5", edge: "before" },
    });
    expect(header("f1", 128, "f6")).toEqual({
      kind: "folder",
      parentId: null,
      before: "f5",
      line: { folderId: "f1", edge: "after" },
    });
  });

  it("sorts beside a nested folder, among its siblings", () => {
    expect(header("f2", 102, "f5")).toMatchObject({
      kind: "folder",
      parentId: "f1",
      before: "f2",
    });
  });

  it("falls back to the nearer edge where it can't go inside", () => {
    // f4 is as deep as it gets; f1 holds four levels, so it only fits at the top.
    expect(header("f4", 112, "f5")).toMatchObject({
      kind: "folder",
      parentId: "f3",
      before: "f4",
    });
    expect(header("f4", 118, "f6")).toMatchObject({
      line: { folderId: "f4", edge: "after" },
    });
    expect(header("f2", 115, "f5")).toMatchObject({ kind: "into" });
    expect(header("f5", 115, "f1")).toMatchObject({
      kind: "folder",
      before: "f6",
    });
    expect(header("f3", 115, "f5")).toMatchObject({ kind: "into" });
    expect(header("f3", 112, "f1")).toBeNull();
  });

  it("offers nothing on itself, inside itself, or where it already is", () => {
    expect(header("f5", 115, "f5")).toBeNull();
    expect(header("f2", 115, "f1")).toBeNull();
    expect(header("f2", 102, "f1")).toBeNull();
    expect(header("f6", 102, "f5")).toBeNull();
    expect(header("f5", 128, "f6")).toBeNull();
  });
});

describe("folderIntoDropAt", () => {
  it("nests unless it's already the last subfolder there or too deep", () => {
    expect(folderIntoDropAt(folders, "f5", "f1")).toEqual({
      kind: "into",
      folderId: "f1",
    });
    expect(folderIntoDropAt(folders, "f2", "f1")).toBeNull();
    expect(folderIntoDropAt(folders, "f5", "f4")).toBeNull();
  });
});

describe("topLevelFolderDropAt", () => {
  it("puts a folder last among the top-level folders", () => {
    expect(topLevelFolderDropAt(folders, "f2")).toEqual({
      kind: "folder",
      parentId: null,
      before: null,
      line: { folderId: "f6", edge: "after" },
    });
    expect(topLevelFolderDropAt(folders, "f6")).toBeNull();
  });
});
