import type { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
import { FolderOutlineIcon } from "../../icons/Icons";
import styles from "./ProjectLookPicker.module.css";
import {
  FOLDER_ICON_LABELS,
  FOLDER_ICONS,
  folderIconComponent,
} from "./folderIcons";
import tints from "./projectTint.module.css";

export interface FolderIconPickerProps {
  /** Null is the plain folder. */
  value: ProjectFolderIcon | null;
  onChange: (icon: ProjectFolderIcon | null) => void;
  /** The folder's colour, so the choices preview it. */
  color?: ProjectColor | null;
  disabled?: boolean;
}

/** A sidebar folder's icon, from the fixed set the computer accepts. */
export function FolderIconPicker({
  value,
  onChange,
  color,
  disabled,
}: FolderIconPickerProps) {
  return (
    <div
      aria-label="Icon"
      className={[styles.grid, color ? tints[color] : ""].join(" ")}
      data-tinted={color ? "" : undefined}
      role="radiogroup"
    >
      {[null, ...FOLDER_ICONS].map((icon) => {
        const Glyph = folderIconComponent(icon) ?? FolderOutlineIcon;
        const label = icon ? FOLDER_ICON_LABELS[icon] : "Default";

        return (
          <button
            aria-checked={value === icon}
            aria-label={label}
            className={[
              styles.iconChoice,
              value === icon ? styles.selected : "",
            ].join(" ")}
            disabled={disabled}
            key={icon ?? "default"}
            role="radio"
            title={label}
            type="button"
            onClick={() => onChange(icon)}
          >
            <Glyph size={16} />
          </button>
        );
      })}
    </div>
  );
}
