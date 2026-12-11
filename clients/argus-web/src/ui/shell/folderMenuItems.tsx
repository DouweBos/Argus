/** The folder rows of a Move to Folder submenu, shared by projects and folders. */

import { flattenFolders, folderParentId } from "@argus/client-core";
import { type ContextMenuItem, Icons } from "@argus/peacock";
import type { ProjectFolder } from "../../lib/protocol";

/** "Clients / Acme" for a nested folder, so same-named ones tell apart. */
export function folderPath(
  folders: readonly ProjectFolder[] | null,
  id: string,
): string {
  const names: string[] = [];
  for (let at: string | null = id; at !== null; ) {
    names.unshift(folders?.find((f) => f.id === at)?.name ?? "");
    at = folderParentId(folders, at);
  }

  return names.join(" / ");
}

/** Every folder `allowed` takes, depth-first, with `current` checked; picking it again does nothing. */
export function folderTargetItems(
  folders: readonly ProjectFolder[] | null,
  {
    current,
    allowed = () => true,
    onPick,
  }: {
    current: string | null;
    allowed?: (folderId: string) => boolean;
    onPick: (folderId: string) => void;
  },
): ContextMenuItem[] {
  return flattenFolders(folders)
    .filter(({ folder }) => folder.id === current || allowed(folder.id))
    .map(({ folder }) => ({
      icon: <Icons.FolderOutlineIcon size={13} />,
      label: folderPath(folders, folder.id),
      selected: folder.id === current,
      onClick: () => {
        if (folder.id !== current) {
          onPick(folder.id);
        }
      },
    }));
}
