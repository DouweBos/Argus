/** The colour and icon pickers a folder's and a project's menus open. */

import {
  FolderIconPicker,
  PickerPopover,
  ProjectColorPicker,
  projectColorKey,
  type ContextMenuPosition,
} from "@argus/peacock";
import type { ProjectFolder, RemoteProject } from "../../lib/protocol";
import { useProjectsStore } from "../../stores/projects";

export type LookPicker =
  | { kind: "folderColor" | "folderIcon"; folder: ProjectFolder }
  | { kind: "projectColor"; project: RemoteProject };

export function ProjectLookPopover({
  picker,
  position,
  onClose,
}: {
  picker: LookPicker;
  position: ContextMenuPosition;
  onClose: () => void;
}) {
  const setFolderAppearance = useProjectsStore((s) => s.setFolderAppearance);
  const setProjectColor = useProjectsStore((s) => s.setProjectColor);
  // Failures land in the notifications log through `request`'s sink.
  const quietly = (call: Promise<void>) => {
    onClose();
    call.catch(() => {});
  };

  return (
    <PickerPopover position={position} width={240} onClose={onClose}>
      {picker.kind === "projectColor" ? (
        <>
          <PickerPopover.Header>Color</PickerPopover.Header>
          <ProjectColorPicker
            noneColor={projectColorKey(picker.project.repo_root)}
            noneLabel="Automatic"
            value={picker.project.color ?? null}
            onChange={(color) =>
              quietly(setProjectColor(picker.project.repo_root, color))
            }
          />
        </>
      ) : picker.kind === "folderColor" ? (
        <>
          <PickerPopover.Header>Color</PickerPopover.Header>
          <ProjectColorPicker
            noneLabel="Default"
            value={picker.folder.color ?? null}
            onChange={(color) =>
              quietly(
                setFolderAppearance(
                  picker.folder.id,
                  color,
                  picker.folder.icon ?? null,
                ),
              )
            }
          />
        </>
      ) : (
        <>
          <PickerPopover.Header>Icon</PickerPopover.Header>
          <FolderIconPicker
            color={picker.folder.color}
            value={picker.folder.icon ?? null}
            onChange={(icon) =>
              quietly(
                setFolderAppearance(
                  picker.folder.id,
                  picker.folder.color ?? null,
                  icon,
                ),
              )
            }
          />
        </>
      )}
    </PickerPopover>
  );
}
