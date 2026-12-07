import { describe, expect, it } from "vitest";
import { groupProjectsByFolder } from "./projectFolders";

const project = (name: string, folder_id?: string | null) => ({
  name,
  folder_id,
});
const names = (list: { name: string }[]) => list.map((p) => p.name);

describe("groupProjectsByFolder", () => {
  const folders = [
    { id: "f2", name: "Clients" },
    { id: "f1", name: "Work" },
  ];
  const projects = [
    project("a", "f1"),
    project("b"),
    project("c", "f2"),
    project("d", null),
    project("e", "f1"),
  ];

  it("lists folders in their order with their members, then the top level", () => {
    const grouped = groupProjectsByFolder(projects, folders);

    expect(grouped.folders.map((g) => g.folder.name)).toEqual([
      "Clients",
      "Work",
    ]);
    expect(names(grouped.folders[0].projects)).toEqual(["c"]);
    expect(names(grouped.folders[1].projects)).toEqual(["a", "e"]);
    expect(names(grouped.topLevel)).toEqual(["b", "d"]);
  });

  it("keeps an empty folder when nothing narrows the list", () => {
    const grouped = groupProjectsByFolder(
      [project("b")],
      [{ id: "f1", name: "Work" }],
    );

    expect(grouped.folders).toHaveLength(1);
    expect(grouped.folders[0].projects).toEqual([]);
  });

  it("puts a project naming an unknown folder at the top level", () => {
    const grouped = groupProjectsByFolder([project("a", "gone")], folders);

    expect(names(grouped.topLevel)).toEqual(["a"]);
  });

  it("treats a host without folders as all top level", () => {
    const grouped = groupProjectsByFolder(projects, undefined);

    expect(grouped.folders).toEqual([]);
    expect(names(grouped.topLevel)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("hides folders with no visible projects while filtering", () => {
    const grouped = groupProjectsByFolder(projects, folders, {
      visible: (p) => p.name !== "c" && p.name !== "d",
    });

    expect(grouped.folders.map((g) => g.folder.name)).toEqual(["Work"]);
    expect(names(grouped.topLevel)).toEqual(["b"]);
  });
});
