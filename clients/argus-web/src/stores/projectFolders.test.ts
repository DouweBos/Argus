// @vitest-environment jsdom
import { resolveProjectColor } from "@argus/peacock";
import { reorderFolders, withoutFolder } from "@argus/client-core";
import type { Transport } from "@argus/remote-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectFolder, RemoteProject } from "../lib/protocol";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { reorderedProjects, useProjectsStore } from "./projects";

const project = (name: string, folder_id?: string | null): RemoteProject => ({
  repo_root: `/src/${name}`,
  name,
  folder_id,
});

/** A host holding a project list and folders, changed by the folder methods. */
function fakeHost(projects: RemoteProject[], folders?: ProjectFolder[]) {
  const host = { projects, folders };
  const handlers: Record<string, (p: Record<string, unknown>) => unknown> = {
    "projects.list": () => ({ ...host }),
    "projects.create_folder": (p) => {
      const folder: ProjectFolder = { id: "new", name: p.name as string };
      if (p.parent_id) {
        folder.parent_id = p.parent_id as string;
      }
      host.folders = [...(host.folders ?? []), folder];

      return { folder };
    },
    "projects.rename_folder": (p) => {
      host.folders = host.folders?.map((f) =>
        f.id === p.folder_id ? { ...f, name: p.name as string } : f,
      );

      return { accepted: true };
    },
    "projects.delete_folder": (p) => {
      const parentId =
        host.folders?.find((f) => f.id === p.folder_id)?.parent_id ?? null;
      host.folders = withoutFolder(host.folders ?? [], p.folder_id as string);
      host.projects = host.projects.map((x) =>
        x.folder_id === p.folder_id ? { ...x, folder_id: parentId } : x,
      );

      return { accepted: true };
    },
    "projects.set_folder_appearance": (p) => {
      host.folders = host.folders?.map((f) =>
        f.id === p.folder_id
          ? {
              ...f,
              color: p.color as ProjectFolder["color"],
              icon: p.icon as ProjectFolder["icon"],
            }
          : f,
      );

      return { accepted: true };
    },
    "projects.set_color": (p) => {
      host.projects = host.projects.map((x) =>
        x.repo_root === p.repo_root
          ? { ...x, color: p.color as RemoteProject["color"] }
          : x,
      );

      return { accepted: true };
    },
    "projects.move_to_folder": (p) => {
      host.projects = host.projects.map((x) =>
        x.repo_root === p.repo_root
          ? { ...x, folder_id: p.folder_id as string | null }
          : x,
      );

      return { accepted: true };
    },
    "projects.reorder": (p) => {
      host.projects = reorderedProjects(
        host.projects,
        p.repo_root as string,
        p.folder_id as string | null,
        p.before_repo_root as string | null,
      );

      return { accepted: true };
    },
    "projects.reorder_folder": (p) => {
      host.folders =
        reorderFolders(
          host.folders ?? [],
          p.folder_id as string,
          p.parent_id as string | null,
          p.before_folder_id as string | null,
        ) ?? host.folders;

      return { accepted: true };
    },
  };
  const request = vi.fn(
    async (method: string, params: Record<string, unknown>) => {
      const handler = handlers[method];
      if (!handler) {
        throw new Error(`no ${method}`);
      }

      return handler(params);
    },
  );
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return { host, request };
}

/** Lets the background refetch after a change land. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => resetHostStores());

describe("project folders", () => {
  it("keeps the folders and each project's folder from projects.list", async () => {
    fakeHost([project("a", "f1"), project("b")], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();

    const state = useProjectsStore.getState();
    expect(state.folders).toEqual([{ id: "f1", name: "Work" }]);
    expect(state.projects[0].folder_id).toBe("f1");
  });

  it("marks a host without folders as unsupported", async () => {
    fakeHost([project("a")]);
    await useProjectsStore.getState().refreshProjects();

    expect(useProjectsStore.getState().folders).toBeNull();
  });

  it("offers looks only to a host that takes them", async () => {
    const { host } = fakeHost([project("a")], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();
    expect(useProjectsStore.getState().looksSupported).toBe(false);

    Object.assign(host, { project_looks: true });
    await useProjectsStore.getState().refreshProjects();
    expect(useProjectsStore.getState().looksSupported).toBe(true);
  });

  it("creates a folder and adds it to the list", async () => {
    const { request } = fakeHost([project("a")], []);
    await useProjectsStore.getState().refreshProjects();

    const folder = await useProjectsStore.getState().createFolder("Clients");

    expect(folder).toEqual({ id: "new", name: "Clients" });
    expect(request).toHaveBeenCalledWith(
      "projects.create_folder",
      { name: "Clients" },
    );
    expect(useProjectsStore.getState().folders).toEqual([folder]);
  });

  it("renames a folder at once", async () => {
    fakeHost([], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();

    const pending = useProjectsStore.getState().renameFolder("f1", "Clients");
    expect(useProjectsStore.getState().folders?.[0].name).toBe("Clients");
    await pending;
    await settled();

    expect(useProjectsStore.getState().folders?.[0].name).toBe("Clients");
  });

  it("deletes a folder and moves its projects back to the top level", async () => {
    const { request } = fakeHost(
      [project("a", "f1"), project("b", "f2")],
      [
        { id: "f1", name: "Work" },
        { id: "f2", name: "Play" },
      ],
    );
    await useProjectsStore.getState().refreshProjects();

    const pending = useProjectsStore.getState().deleteFolder("f1");
    const now = useProjectsStore.getState();
    expect(now.folders?.map((f) => f.id)).toEqual(["f2"]);
    expect(now.projects.map((p) => p.folder_id)).toEqual([null, "f2"]);
    await pending;

    expect(request).toHaveBeenCalledWith(
      "projects.delete_folder",
      { folder_id: "f1" },
    );
  });

  it("moves a project into a folder and back out", async () => {
    const { request } = fakeHost([project("a")], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();
    const { moveToFolder } = useProjectsStore.getState();

    await moveToFolder("/src/a", "f1");
    expect(useProjectsStore.getState().projects[0].folder_id).toBe("f1");
    await moveToFolder("/src/a", null);
    await settled();

    expect(useProjectsStore.getState().projects[0].folder_id).toBeNull();
    expect(request).toHaveBeenCalledWith(
      "projects.move_to_folder",
      { repo_root: "/src/a", folder_id: null },
    );
  });

  it("undoes an optimistic move the host refuses", async () => {
    const { request } = fakeHost([project("a")], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();
    request.mockImplementationOnce(async () => {
      throw new Error("refused");
    });

    await expect(
      useProjectsStore.getState().moveToFolder("/src/a", "f1"),
    ).rejects.toThrow("refused");
    await settled();

    expect(useProjectsStore.getState().projects[0].folder_id).toBeUndefined();
  });

  it("reorders a project before another, into that one's folder", async () => {
    const { request } = fakeHost(
      [project("a"), project("b", "f1"), project("c", "f1"), project("d")],
      [{ id: "f1", name: "Work" }],
    );
    await useProjectsStore.getState().refreshProjects();
    const names = () => useProjectsStore.getState().projects.map((p) => p.name);

    const pending = useProjectsStore
      .getState()
      .reorderProject("/src/d", "f1", "/src/c");
    expect(names()).toEqual(["a", "b", "d", "c"]);
    expect(useProjectsStore.getState().projects[2].folder_id).toBe("f1");
    await pending;
    await settled();

    expect(request).toHaveBeenCalledWith("projects.reorder", {
      repo_root: "/src/d",
      folder_id: "f1",
      before_repo_root: "/src/c",
    });
    expect(names()).toEqual(["a", "b", "d", "c"]);
  });

  it("puts a project last when there's nothing to go before", async () => {
    fakeHost([project("a"), project("b", "f1"), project("c")], [
      { id: "f1", name: "Work" },
    ]);
    await useProjectsStore.getState().refreshProjects();

    await useProjectsStore.getState().reorderProject("/src/a", null, null);
    // A `before` in another folder is no anchor either.
    await useProjectsStore.getState().reorderProject("/src/c", null, "/src/b");
    await settled();

    const projects = useProjectsStore.getState().projects;
    expect(projects.map((p) => p.name)).toEqual(["b", "a", "c"]);
    expect(projects[1].folder_id).toBeNull();
  });

  it("undoes an optimistic reorder the host refuses", async () => {
    const { request } = fakeHost([project("a"), project("b")], []);
    await useProjectsStore.getState().refreshProjects();
    request.mockImplementationOnce(async () => {
      throw new Error("refused");
    });

    await expect(
      useProjectsStore.getState().reorderProject("/src/b", null, "/src/a"),
    ).rejects.toThrow("refused");
    await settled();

    expect(useProjectsStore.getState().projects.map((p) => p.name)).toEqual([
      "a",
      "b",
    ]);
  });

  it("reorders a folder before another, or last", async () => {
    const { request } = fakeHost(
      [],
      ["f1", "f2", "f3"].map((id) => ({ id, name: id })),
    );
    await useProjectsStore.getState().refreshProjects();
    const ids = () => useProjectsStore.getState().folders?.map((f) => f.id);

    const pending = useProjectsStore.getState().reorderFolder("f3", null, "f1");
    expect(ids()).toEqual(["f3", "f1", "f2"]);
    await pending;
    await settled();
    expect(request).toHaveBeenCalledWith("projects.reorder_folder", {
      folder_id: "f3",
      parent_id: null,
      before_folder_id: "f1",
    });
    expect(ids()).toEqual(["f3", "f1", "f2"]);

    await useProjectsStore.getState().reorderFolder("f3", null, null);
    await settled();
    expect(ids()).toEqual(["f1", "f2", "f3"]);
  });

  it("nests a folder inside another and back out", async () => {
    const { request } = fakeHost(
      [],
      ["f1", "f2", "f3"].map((id) => ({ id, name: id })),
    );
    await useProjectsStore.getState().refreshProjects();
    const parent = (id: string) =>
      useProjectsStore.getState().folders?.find((f) => f.id === id)?.parent_id;

    await useProjectsStore.getState().reorderFolder("f3", "f1", null);
    await settled();
    expect(request).toHaveBeenCalledWith("projects.reorder_folder", {
      folder_id: "f3",
      parent_id: "f1",
      before_folder_id: null,
    });
    expect(parent("f3")).toBe("f1");

    await useProjectsStore.getState().reorderFolder("f3", null, "f1");
    await settled();
    expect(parent("f3")).toBeNull();
    expect(useProjectsStore.getState().folders?.[0].id).toBe("f3");
  });

  it("creates a folder inside another", async () => {
    const { request } = fakeHost([], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();

    await useProjectsStore.getState().createFolder("Inner", "f1");

    expect(request).toHaveBeenCalledWith("projects.create_folder", {
      name: "Inner",
      parent_id: "f1",
    });
  });

  it("moves a deleted folder's projects and subfolders up to its parent", async () => {
    fakeHost(
      [project("a", "f2"), project("b", "f3")],
      [
        { id: "f1", name: "Top" },
        { id: "f2", name: "Mid", parent_id: "f1" },
        { id: "f3", name: "Low", parent_id: "f2" },
      ],
    );
    await useProjectsStore.getState().refreshProjects();

    const pending = useProjectsStore.getState().deleteFolder("f2");
    const state = useProjectsStore.getState();
    expect(state.folders?.map((f) => [f.id, f.parent_id])).toEqual([
      ["f1", undefined],
      ["f3", "f1"],
    ]);
    expect(state.projects.map((p) => p.folder_id)).toEqual(["f1", "f3"]);
    await pending;
  });

  it("sends nothing when a folder wouldn't move", async () => {
    const { request } = fakeHost(
      [],
      ["f1", "f2"].map((id) => ({ id, name: id })),
    );
    await useProjectsStore.getState().refreshProjects();
    request.mockClear();

    await useProjectsStore.getState().reorderFolder("f1", null, "f2");
    await useProjectsStore.getState().reorderFolder("f2", null, null);
    await useProjectsStore.getState().reorderFolder("gone", null, "f1");
    // Into itself is refused, as the host would.
    await useProjectsStore.getState().reorderFolder("f1", "f1", null);

    expect(request).not.toHaveBeenCalled();
  });

  it("undoes an optimistic folder reorder the host refuses", async () => {
    const { request } = fakeHost(
      [],
      ["f1", "f2"].map((id) => ({ id, name: id })),
    );
    await useProjectsStore.getState().refreshProjects();
    request.mockImplementationOnce(async () => {
      throw new Error("refused");
    });

    await expect(
      useProjectsStore.getState().reorderFolder("f2", null, "f1"),
    ).rejects.toThrow("refused");
    await settled();

    expect(useProjectsStore.getState().folders?.map((f) => f.id)).toEqual([
      "f1",
      "f2",
    ]);
  });

  it("sets a folder's colour and icon at once", async () => {
    const { request } = fakeHost([], [{ id: "f1", name: "Work" }]);
    await useProjectsStore.getState().refreshProjects();

    const pending = useProjectsStore
      .getState()
      .setFolderAppearance("f1", "teal", "flask");
    expect(useProjectsStore.getState().folders?.[0]).toMatchObject({
      color: "teal",
      icon: "flask",
    });
    await pending;
    await settled();

    expect(request).toHaveBeenCalledWith("projects.set_folder_appearance", {
      folder_id: "f1",
      color: "teal",
      icon: "flask",
    });
    expect(useProjectsStore.getState().folders?.[0].icon).toBe("flask");
  });

  it("feeds a project's picked colour to every badge, and Automatic clears it", async () => {
    const { request } = fakeHost([project("a")], []);
    await useProjectsStore.getState().refreshProjects();
    const { setProjectColor } = useProjectsStore.getState();

    await setProjectColor("/src/a", "pink");
    expect(resolveProjectColor("/src/a")).toBe("pink");
    await settled();
    expect(useProjectsStore.getState().projects[0].color).toBe("pink");

    await setProjectColor("/src/a", null);
    await settled();

    expect(request).toHaveBeenLastCalledWith("projects.list", {});
    expect(resolveProjectColor("/src/a")).not.toBe("pink");
  });
});
