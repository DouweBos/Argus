/**
 * Dragging a sidebar folder by its header to sort it among the folders. The
 * lists' drop handlers hand it their events first; it takes only its own drags.
 */

import { type DragEvent, useState } from "react";
import { type FolderDrop, folderDropAt, siblingFolderBlocks } from "./sidebarDrop";

const DRAG_TYPE = "application/x-argus-project-folder";

export interface FolderDrag {
  /** The header's drag props and look, for `AppSidebarFolder`. */
  folderProps: (folderId: string) => {
    "data-drop-folder": string;
    dragging: boolean;
    dropIndicator: "after" | "before" | undefined;
    onDragStart: (e: DragEvent<HTMLDivElement>) => void;
    onDragEnd: () => void;
  };
  /** Each returns whether a folder is being dragged, so the event was its. */
  over: (e: DragEvent<HTMLDivElement>) => boolean;
  leave: (e: DragEvent<HTMLDivElement>) => boolean;
  drop: (e: DragEvent<HTMLDivElement>) => boolean;
}

export function useFolderDrag(
  reorder: (folderId: string, beforeFolderId: string | null) => void,
): FolderDrag {
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<FolderDrop | null>(null);

  const end = () => {
    setDragging(null);
    setTarget(null);
  };

  return {
    folderProps: (folderId) => ({
      "data-drop-folder": folderId,
      dragging: dragging === folderId,
      dropIndicator:
        target?.line.folderId === folderId ? target.line.edge : undefined,
      onDragStart: (e) => {
        e.dataTransfer.setData(DRAG_TYPE, folderId);
        e.dataTransfer.effectAllowed = "move";
        setDragging(folderId);
      },
      onDragEnd: end,
    }),
    over: (e) => {
      if (!dragging) {
        return false;
      }
      const next = folderDropAt({
        blocks: siblingFolderBlocks(e.currentTarget),
        y: e.clientY,
        dragging,
      });
      // Fires every few ms while hovering; keep the state when nothing moved.
      setTarget((now) =>
        JSON.stringify(now) === JSON.stringify(next) ? now : next,
      );
      if (next) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }

      return true;
    },
    leave: (e) => {
      if (!dragging) {
        return false;
      }
      const list = e.currentTarget.parentElement;
      if (!list?.contains(e.relatedTarget as Node | null)) {
        setTarget(null);
      }

      return true;
    },
    drop: (e) => {
      if (!dragging) {
        return false;
      }
      e.preventDefault();
      if (target) {
        reorder(dragging, target.before);
      }
      end();

      return true;
    },
  };
}
