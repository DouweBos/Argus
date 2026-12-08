import type { ProjectColor } from "@argus/remote-protocol";
import { PROJECT_COLOR_LABELS, PROJECT_COLORS } from "../../lib/projectAccent";
import styles from "./ProjectLookPicker.module.css";
import tints from "./projectTint.module.css";

export interface ProjectColorPickerProps {
  /** Null is the unpicked look. */
  value: ProjectColor | null;
  onChange: (color: ProjectColor | null) => void;
  /** What no colour means: a folder's "Default", a project's "Automatic". */
  noneLabel: string;
  /** Shown inside the none swatch, e.g. the colour a project's path picks. */
  noneColor?: ProjectColor;
  disabled?: boolean;
}

/** A project's or folder's colour, from the project-accent palette. */
export function ProjectColorPicker({
  value,
  onChange,
  noneLabel,
  noneColor,
  disabled,
}: ProjectColorPickerProps) {
  return (
    <div aria-label="Colour" className={styles.grid} role="radiogroup">
      <button
        aria-checked={value === null}
        aria-label={noneLabel}
        className={[
          styles.swatch,
          styles.none,
          noneColor ? tints[noneColor] : "",
          value === null ? styles.selected : "",
        ].join(" ")}
        disabled={disabled}
        role="radio"
        title={noneLabel}
        type="button"
        onClick={() => onChange(null)}
      />
      {PROJECT_COLORS.map((color) => (
        <button
          aria-checked={value === color}
          aria-label={PROJECT_COLOR_LABELS[color]}
          className={[
            styles.swatch,
            tints[color],
            value === color ? styles.selected : "",
          ].join(" ")}
          disabled={disabled}
          key={color}
          role="radio"
          title={PROJECT_COLOR_LABELS[color]}
          type="button"
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}
