import type { RunnerIcon as RunnerMark } from "@argus/remote-protocol";
import { TerminalIcon } from "../../icons/Icons";
import styles from "./RunnerIcon.module.css";

export interface RunnerIconProps {
  /** The runner's mark from the host; absent draws the generic glyph. */
  icon?: RunnerMark | null;
  size?: number;
  /** Names the mark for screen readers; omit when a label sits next to it. */
  label?: string;
  className?: string;
}

/** A runner's monochrome mark, tinted with the surrounding text colour. */
export function RunnerIcon({
  icon,
  size = 14,
  label,
  className,
}: RunnerIconProps) {
  const classes = className ? `${styles.icon} ${className}` : styles.icon;
  const a11y = label
    ? { role: "img", "aria-label": label }
    : { "aria-hidden": true };

  if (!icon) {
    return <TerminalIcon {...a11y} className={classes} size={size} />;
  }

  return (
    <svg
      {...a11y}
      className={classes}
      fill="currentColor"
      height={size}
      viewBox={`${icon.minX} ${icon.minY} ${icon.width} ${icon.height}`}
      width={size}
    >
      {icon.paths.map((path, i) => (
        <path
          key={i}
          d={path.d}
          fillRule={path.evenOdd ? "evenodd" : undefined}
        />
      ))}
    </svg>
  );
}
