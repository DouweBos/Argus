/**
 * Sidebar folders' actions: New Folder, a folder's Rename and Delete Folder,
 * and a project's Move to Folder, with the menus and dialogs they open.
 * Folders are the host's, so every client of it sees the same ones.
 */

import { type ReactNode, useState } from "react";
import {
  ContextMenu,
  type ContextMenuItem,
  type ContextMenuPosition,
  Icons,
} from "@argus/peacock";
import type { ProjectFolder, RemoteProject } from "../../lib/protocol";
import { useConnectionStore } from "../../stores/connection";
import { useProjectsStore } from "../../stores/projects";
import { DeleteFolderDialog, FolderNameDialog } from "./FolderDialogs";

type FolderDialog =
  | { kind: "new"; moveRepoRoot?: string }
  | { kind: "rename"; folder: ProjectFolder }
  | { kind: "delete"; folder: ProjectFolder; count: number };

export interface FolderActions {
  /** The host has folders and this device may change them. */
  enabled: boolean;
  newFolder: () => void;
  folderMenu: (
    folder: ProjectFolder,
    count: number,
    position: ContextMenuPosition,
  ) => void;
  projectMenu: (project: RemoteProject, position: ContextMenuPosition) => void;
  move: (repoRoot: string, folderId: string | null) => void;
  /** The open menu or dialog, rendered once by the sidebar. */
  overlay: ReactNode;
}

export function useFolderActions(): FolderActions {
  const folders = useProjectsStore((s) => s.folders);
  const createFolder = useProjectsStore((s) => s.createFolder);
  const renameFolder = useProjectsStore((s) => s.renameFolder);
  const deleteFolder = useProjectsStore((s) => s.deleteFolder);
  const moveToFolder = useProjectsStore((s) => s.moveToFolder);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const [menu, setMenu] = useState<{
    items: ContextMenuItem[];
    position: ContextMenuPosition;
  } | null>(null);
  const [dialog, setDialog] = useState<FolderDialog | null>(null);

  // Failures land in the notifications log through `request`'s sink.
  const move = (repoRoot: string, folderId: string | null) => {
    moveToFolder(repoRoot, folderId).catch(() => {});
  };

  const folderMenu: FolderActions["folderMenu"] = (folder, count, position) =>
    setMenu({
      position,
      items: [
        {
          icon: <Icons.PencilIcon size={11} />,
          label: "Rename",
          onClick: () => setDialog({ kind: "rename", folder }),
        },
        { separator: true },
        {
          danger: true,
          icon: <Icons.TrashIcon size={12} />,
          label: "Delete Folder",
          onClick: () => setDialog({ kind: "delete", folder, count }),
        },
      ],
    });

  const projectMenu: FolderActions["projectMenu"] = (project, position) => {
    const current = project.folder_id ?? null;
    const children: ContextMenuItem[] = [
      ...(folders ?? []).map(
        (folder): ContextMenuItem => ({
          icon: <Icons.FolderOutlineIcon size={13} />,
          label: folder.name,
          selected: folder.id === current,
          onClick: () => {
            if (folder.id !== current) {
              move(project.repo_root, folder.id);
            }
          },
        }),
      ),
      ...(folders?.length ? [{ separator: true } as const] : []),
      {
        icon: <Icons.FolderPlusIcon size={13} />,
        label: "New Folder",
        onClick: () =>
          setDialog({ kind: "new", moveRepoRoot: project.repo_root }),
      },
      ...(current
        ? [
            { separator: true } as const,
            {
              label: "Remove from Folder",
              onClick: () => move(project.repo_root, null),
            },
          ]
        : []),
    ];
    setMenu({ position, items: [{ label: "Move to Folder", children }] });
  };

  const close = () => setDialog(null);
  const overlay = (
    <>
      {menu && (
        <ContextMenu
          items={menu.items}
          position={menu.position}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog?.kind === "new" && (
        <FolderNameDialog
          confirmLabel="Create"
          title="New Folder"
          onCancel={close}
          onSave={(name) => {
            close();
            const repoRoot = dialog.moveRepoRoot;
            createFolder(name)
              .then((folder) =>
                repoRoot ? moveToFolder(repoRoot, folder.id) : undefined,
              )
              .catch(() => {});
          }}
        />
      )}
      {dialog?.kind === "rename" && (
        <FolderNameDialog
          confirmLabel="Rename"
          initial={dialog.folder.name}
          title="Rename Folder"
          onCancel={close}
          onSave={(name) => {
            close();
            if (name !== dialog.folder.name) {
              renameFolder(dialog.folder.id, name).catch(() => {});
            }
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteFolderDialog
          count={dialog.count}
          name={dialog.folder.name}
          onCancel={close}
          onConfirm={() => {
            close();
            deleteFolder(dialog.folder.id).catch(() => {});
          }}
        />
      )}
    </>
  );

  return {
    enabled: hasControl && folders !== null,
    newFolder: () => setDialog({ kind: "new" }),
    folderMenu,
    projectMenu,
    move,
    overlay,
  };
}
