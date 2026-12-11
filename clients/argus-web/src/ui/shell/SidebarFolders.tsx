/**
 * Sidebar folders' actions: New Folder, a folder's Rename, Color, Icon and
 * Delete Folder, and a project's Move to Folder, Color and Mute
 * Notifications, with the menus, pickers and dialogs they open.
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
import { setProjectMuted } from "../../stores/notificationMute";
import { useProjectsStore } from "../../stores/projects";
import { DeleteFolderDialog, FolderNameDialog } from "./FolderDialogs";
import { type LookPicker, ProjectLookPopover } from "./ProjectLookPopover";
import { muteItem } from "./SessionTriageMenu";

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
  /** Into `folderId` before `beforeRepoRoot`, or last there when null. */
  reorder: (
    repoRoot: string,
    folderId: string | null,
    beforeRepoRoot: string | null,
  ) => void;
  /** Just before `beforeFolderId` among the folders, or last when null. */
  reorderFolder: (folderId: string, beforeFolderId: string | null) => void;
  /** The open menu or dialog, rendered once by the sidebar. */
  overlay: ReactNode;
}

export function useFolderActions(): FolderActions {
  const folders = useProjectsStore((s) => s.folders);
  const looksSupported = useProjectsStore((s) => s.looksSupported);
  const createFolder = useProjectsStore((s) => s.createFolder);
  const renameFolder = useProjectsStore((s) => s.renameFolder);
  const deleteFolder = useProjectsStore((s) => s.deleteFolder);
  const moveToFolder = useProjectsStore((s) => s.moveToFolder);
  const reorderProject = useProjectsStore((s) => s.reorderProject);
  const reorderFolderInStore = useProjectsStore((s) => s.reorderFolder);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const [menu, setMenu] = useState<{
    items: ContextMenuItem[];
    position: ContextMenuPosition;
  } | null>(null);
  const [dialog, setDialog] = useState<FolderDialog | null>(null);
  const [picker, setPicker] = useState<{
    look: LookPicker;
    position: ContextMenuPosition;
  } | null>(null);
  const pick = (look: LookPicker, position: ContextMenuPosition) => () =>
    setPicker({ look, position });

  // Failures land in the notifications log through `request`'s sink.
  const move = (repoRoot: string, folderId: string | null) => {
    moveToFolder(repoRoot, folderId).catch(() => {});
  };
  const reorder: FolderActions["reorder"] = (repoRoot, folderId, before) => {
    reorderProject(repoRoot, folderId, before).catch(() => {});
  };

  const reorderFolder: FolderActions["reorderFolder"] = (id, before) => {
    reorderFolderInStore(id, before).catch(() => {});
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
        ...(looksSupported
          ? [
              {
                icon: <Icons.PaintbrushIcon size={12} />,
                label: "Color",
                onClick: pick({ kind: "folderColor", folder }, position),
              },
              {
                icon: <Icons.StarIcon size={12} />,
                label: "Icon",
                onClick: pick({ kind: "folderIcon", folder }, position),
              },
            ]
          : []),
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
    setMenu({
      position,
      items: [
        { label: "Move to Folder", children },
        ...(looksSupported
          ? [
              {
                icon: <Icons.PaintbrushIcon size={12} />,
                label: "Color",
                onClick: pick({ kind: "projectColor", project }, position),
              },
            ]
          : []),
        ...muteItem(project.notifications_muted, (muted) => {
          setProjectMuted(project.repo_root, muted).catch(() => {});
        }),
      ],
    });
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
      {picker && (
        <ProjectLookPopover
          picker={picker.look}
          position={picker.position}
          onClose={() => setPicker(null)}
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
    reorder,
    reorderFolder,
    overlay,
  };
}
