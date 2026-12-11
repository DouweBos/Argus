/**
 * Sidebar folders' actions: New Folder, a folder's Rename, Color, Icon, New
 * Folder Inside, Move to Folder and Delete Folder, and a project's Move to
 * Folder, Color and Mute Notifications, with the menus, pickers and dialogs they open.
 * Folders are the host's, so every client of it sees the same ones.
 */

import { type ReactNode, useState } from "react";
import {
  canNestFolder,
  FOLDER_MAX_DEPTH,
  folderDepth,
  folderParentId,
} from "@argus/client-core";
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
import { folderPath, folderTargetItems } from "./folderMenuItems";
import { type LookPicker, ProjectLookPopover } from "./ProjectLookPopover";
import { muteItem } from "./SessionTriageMenu";

type FolderDialog =
  | { kind: "new"; moveRepoRoot?: string; parentId?: string }
  | { kind: "rename"; folder: ProjectFolder }
  | { kind: "delete"; folder: ProjectFolder };

export interface FolderActions {
  /** The host has folders and this device may change them. */
  enabled: boolean;
  newFolder: () => void;
  folderMenu: (folder: ProjectFolder, position: ContextMenuPosition) => void;
  projectMenu: (project: RemoteProject, position: ContextMenuPosition) => void;
  move: (repoRoot: string, folderId: string | null) => void;
  /** Into `folderId` before `beforeRepoRoot`, or last there when null. */
  reorder: (
    repoRoot: string,
    folderId: string | null,
    beforeRepoRoot: string | null,
  ) => void;
  /** Into `parentId` (null = top level) just before `beforeFolderId`, or last there when null. */
  reorderFolder: (
    folderId: string,
    parentId: string | null,
    beforeFolderId: string | null,
  ) => void;
  /** The open menu or dialog, rendered once by the sidebar. */
  overlay: ReactNode;
}

export function useFolderActions(): FolderActions {
  const folders = useProjectsStore((s) => s.folders);
  const projects = useProjectsStore((s) => s.projects);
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

  const reorderFolder: FolderActions["reorderFolder"] = (id, parent, before) => {
    reorderFolderInStore(id, parent, before).catch(() => {});
  };
  const folderMenu: FolderActions["folderMenu"] = (folder, position) => {
    const parent = folderParentId(folders, folder.id);
    const targets = folderTargetItems(folders, {
      current: parent,
      allowed: (id) => canNestFolder(folders, folder.id, id),
      onPick: (id) => reorderFolder(folder.id, id, null),
    });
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
        ...(folderDepth(folders, folder.id) < FOLDER_MAX_DEPTH
          ? [
              {
                icon: <Icons.FolderPlusIcon size={13} />,
                label: "New Folder Inside",
                onClick: () => setDialog({ kind: "new", parentId: folder.id }),
              },
            ]
          : []),
        {
          label: "Move to Folder",
          children: [
            ...targets,
            ...(targets.length ? [{ separator: true } as const] : []),
            {
              label: "Top Level",
              selected: parent === null,
              onClick: () => {
                if (parent !== null) {
                  reorderFolder(folder.id, null, null);
                }
              },
            },
          ],
        },
        { separator: true },
        {
          danger: true,
          icon: <Icons.TrashIcon size={12} />,
          label: "Delete Folder",
          onClick: () => setDialog({ kind: "delete", folder }),
        },
      ],
    });
  };

  const projectMenu: FolderActions["projectMenu"] = (project, position) => {
    const current = project.folder_id ?? null;
    const children: ContextMenuItem[] = [
      ...folderTargetItems(folders, {
        current,
        onPick: (id) => move(project.repo_root, id),
      }),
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
  const deletingParent =
    dialog?.kind === "delete" ? folderParentId(folders, dialog.folder.id) : null;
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
            createFolder(name, dialog.parentId)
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
          count={
            projects.filter((p) => p.folder_id === dialog.folder.id).length
          }
          name={dialog.folder.name}
          parentName={
            deletingParent ? folderPath(folders, deletingParent) : null
          }
          subfolders={
            (folders ?? []).filter(
              (f) => folderParentId(folders, f.id) === dialog.folder.id,
            ).length
          }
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
