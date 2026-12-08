import { useState, type CSSProperties, type HTMLAttributes } from "react";
import { useProjectAccent } from "../../lib/projectAccent";
import styles from "./ProjectBadge.module.css";

/** Two letters for a project: the first of two words, else its first two. */
export function projectInitials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`
      : (words[0] ?? name).slice(0, 2);

  return letters.toUpperCase();
}

export interface ProjectBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  name: string;
  /** The project's path, which picks its colour (or the one the user picked); without one it stays neutral. */
  projectKey?: string;
  size?: "lg" | "md" | "sm";
  /** The project's own icon (an image URL); the initials stand in without one or when it fails to load. */
  iconSrc?: string | null;
}

/** A project's icon, else its coloured initials, as Argus for Mac draws them. */
export function ProjectBadge({
  name,
  projectKey,
  size = "sm",
  iconSrc,
  className,
  ...rest
}: ProjectBadgeProps) {
  // Remembers the source that failed, so a new one gets its own try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const icon = iconSrc && iconSrc !== failedSrc ? iconSrc : null;
  // The project palette is data, not theme: the tint rides a custom property.
  const accent = useProjectAccent(projectKey);
  const tint = accent
    ? ({ "--project-tint": accent } as CSSProperties)
    : undefined;

  return (
    <span
      aria-hidden
      className={[
        styles.badge,
        styles[size],
        icon ? styles.withIcon : "",
        !icon && projectKey ? styles.tinted : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={icon ? undefined : tint}
      {...rest}
    >
      {icon ? (
        <img
          alt=""
          className={styles.icon}
          draggable={false}
          src={icon}
          onError={() => setFailedSrc(icon)}
        />
      ) : (
        projectInitials(name)
      )}
    </span>
  );
}
