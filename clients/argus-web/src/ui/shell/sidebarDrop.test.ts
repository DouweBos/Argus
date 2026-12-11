import { describe, expect, it } from "vitest";
import {
  type DropGroup,
  type FolderBlock,
  folderDropAt,
  sidebarDropAt,
} from "./sidebarDrop";

/** Three 40px projects with 10px between them, from y = 100. */
const groups: DropGroup[] = ["a", "b", "c"].map((name, i) => ({
  repoRoot: `/src/${name}`,
  top: 100 + i * 50,
  bottom: 140 + i * 50,
}));
const outside = { repoRoot: "/src/x", folderId: "other" };

describe("sidebarDropAt", () => {
  it("inserts before the project whose upper half the pointer is over", () => {
    expect(
      sidebarDropAt({ folderId: null, groups, y: 155, dragging: outside }),
    ).toEqual({
      kind: "insert",
      folderId: null,
      before: "/src/b",
      line: { repoRoot: "/src/b", edge: "before" },
    });
  });

  it("puts it last below the last project's middle", () => {
    expect(
      sidebarDropAt({ folderId: "f1", groups, y: 230, dragging: outside }),
    ).toEqual({
      kind: "insert",
      folderId: "f1",
      before: null,
      line: { repoRoot: "/src/c", edge: "after" },
    });
  });

  it("moves into a folder through its header, but not into its own", () => {
    expect(
      sidebarDropAt({ folderId: "f1", groups, y: 90, dragging: outside }),
    ).toEqual({ kind: "folder", folderId: "f1" });
    expect(
      sidebarDropAt({
        folderId: "f1",
        groups,
        y: 90,
        dragging: { repoRoot: "/src/a", folderId: "f1" },
      }),
    ).toBeNull();
  });

  it("offers nothing right beside the dragged project itself", () => {
    const b = { repoRoot: "/src/b", folderId: null };
    expect(sidebarDropAt({ folderId: null, groups, y: 155, dragging: b })).toBeNull();
    expect(sidebarDropAt({ folderId: null, groups, y: 185, dragging: b })).toBeNull();
    expect(
      sidebarDropAt({ folderId: null, groups, y: 105, dragging: b }),
    ).toMatchObject({ before: "/src/a" });
  });

  it("drops onto an empty top level with no line", () => {
    expect(
      sidebarDropAt({ folderId: null, groups: [], y: 10, dragging: outside }),
    ).toEqual({ kind: "insert", folderId: null, before: null, line: null });
  });
});

/** Three 30px folders with 10px between them, from y = 100. */
const blocks: FolderBlock[] = ["f1", "f2", "f3"].map((folderId, i) => ({
  folderId,
  top: 100 + i * 40,
  bottom: 130 + i * 40,
}));

describe("folderDropAt", () => {
  it("inserts before the folder whose upper half the pointer is over", () => {
    expect(folderDropAt({ blocks, y: 105, dragging: "f3" })).toEqual({
      before: "f1",
      line: { folderId: "f1", edge: "before" },
    });
  });

  it("puts it last below the last folder's middle, or past every folder", () => {
    const last = {
      before: null,
      line: { folderId: "f3", edge: "after" },
    };
    expect(folderDropAt({ blocks, y: 200, dragging: "f1" })).toEqual(last);
    expect(folderDropAt({ blocks, y: 400, dragging: "f1" })).toEqual(last);
  });

  it("offers nothing right beside the dragged folder itself", () => {
    expect(folderDropAt({ blocks, y: 145, dragging: "f2" })).toBeNull();
    expect(folderDropAt({ blocks, y: 175, dragging: "f2" })).toBeNull();
    expect(folderDropAt({ blocks, y: 105, dragging: "f2" })).toMatchObject({
      before: "f1",
    });
  });

  it("offers nothing for a folder that isn't among them", () => {
    expect(folderDropAt({ blocks, y: 105, dragging: "gone" })).toBeNull();
  });
});
