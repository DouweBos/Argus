/**
 * Dragging projects and folders around the sidebar: what's dragged, where it
 * would land, and the props that wire both onto the folders, projects and the
 * top level. Folders nest, so a folder's handlers claim the events over it
 * before the folder around it sees them.
 */

import { type DragEvent, useState } from "react";
import type { ProjectFolder, RemoteProject } from "../../lib/protocol";
import type { FolderActions } from "./SidebarFolders";
import {
  dropGroupsIn,
  folderHeaderDropAt,
  folderIntoDropAt,
  projectDropAt,
  type SidebarDragged,
  type SidebarDrop,
  topLevelFolderDropAt,
} from "./sidebarDrop";

const PROJECT_TYPE = "application/x-argus-project";
const FOLDER_TYPE = "application/x-argus-project-folder";

/** Which element claimed the drop: a folder's id, or the top level. */
const TOP = "";

type Target = SidebarDrop & { list: string };

export function useSidebarDrag(
  folders: readonly ProjectFolder[],
  actions: FolderActions,
) {
  const [dragging, setDragging] = useState<SidebarDragged | null>(null);
  const [target, setTarget] = useState<Target | null>(null);

  const end = () => {
    setDragging(null);
    setTarget(null);
  };
  const resolve = (e: DragEvent<HTMLDivElement>, list: string) => {
    if (!dragging) {
      return null;
    }
    const el = e.currentTarget;
    const y = e.clientY;
    if (list === TOP) {
      return dragging.kind === "folder"
        ? topLevelFolderDropAt(folders, dragging.id)
        : projectDropAt({ folderId: null, groups: dropGroupsIn(el), y, dragging });
    }
    const header = el.querySelector(":scope > [data-folder-header]");
    const rect = header?.getBoundingClientRect();
    if (rect && y >= rect.top && y < rect.bottom) {
      return folderHeaderDropAt({
        folders,
        folderId: list,
        top: rect.top,
        bottom: rect.bottom,
        y,
        dragging,
      });
    }

    return dragging.kind === "folder"
      ? folderIntoDropAt(folders, dragging.id, list)
      : projectDropAt({ folderId: list, groups: dropGroupsIn(el), y, dragging });
  };

  const handlers = (list: string) => ({
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      if (!dragging) {
        return;
      }
      // The innermost folder decides; the ones around it would only overrule it.
      e.stopPropagation();
      const at = resolve(e, list);
      const next = at && { ...at, list };
      // Fires every few ms while hovering; keep the state when nothing moved.
      setTarget((now) =>
        JSON.stringify(now) === JSON.stringify(next) ? now : next,
      );
      if (next) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setTarget((now) => (now?.list === list ? null : now));
      }
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragging && target) {
        land(dragging, target);
      }
      end();
    },
  });
  const land = (from: SidebarDragged, to: SidebarDrop) => {
    if (from.kind === "project") {
      if (to.kind === "into") {
        actions.move(from.repoRoot, to.folderId);
      } else if (to.kind === "project") {
        actions.reorder(from.repoRoot, to.folderId, to.before);
      }
    } else if (to.kind === "into") {
      actions.reorderFolder(from.id, to.folderId, null);
    } else if (to.kind === "folder") {
      actions.reorderFolder(from.id, to.parentId, to.before);
    }
  };

  const projectLine = target?.kind === "project" ? target.line : null;
  const folderLine = target?.kind === "folder" ? target.line : null;

  return {
    /** A project is being dragged out of a folder: the top level shows even when empty. */
    fromFolder: dragging?.kind === "project" && dragging.folderId !== null,
    folderProps: (folderId: string) => ({
      "data-drop-folder": folderId,
      dragging: dragging?.kind === "folder" && dragging.id === folderId,
      dropTarget: target?.kind === "into" && target.folderId === folderId,
      dropIndicator:
        folderLine?.folderId === folderId ? folderLine.edge : undefined,
      onDragStart: (e: DragEvent<HTMLDivElement>) => {
        e.dataTransfer.setData(FOLDER_TYPE, folderId);
        e.dataTransfer.effectAllowed = "move";
        setDragging({ kind: "folder", id: folderId });
      },
      onDragEnd: end,
      ...handlers(folderId),
    }),
    projectProps: (project: RemoteProject) => ({
      dragging:
        dragging?.kind === "project" && dragging.repoRoot === project.repo_root,
      dropIndicator:
        projectLine?.repoRoot === project.repo_root
          ? projectLine.edge
          : undefined,
      onDragStart: (e: DragEvent<HTMLDivElement>) => {
        e.dataTransfer.setData(PROJECT_TYPE, project.repo_root);
        e.dataTransfer.effectAllowed = "move";
        setDragging({
          kind: "project",
          repoRoot: project.repo_root,
          folderId: project.folder_id ?? null,
        });
      },
      onDragEnd: end,
    }),
    topProps: () => ({
      active: target?.list === TOP && target.kind === "project" && !projectLine,
      ...handlers(TOP),
    }),
  };
}
