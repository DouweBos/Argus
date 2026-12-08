import type { RemoteProject } from "./protocol";

/** The image source for a project's badge, or undefined to draw its initials. */
export function projectIconSrc(
  project: Pick<RemoteProject, "icon_png"> | null | undefined,
): string | undefined {
  const png = project?.icon_png;

  return png ? `data:image/png;base64,${png}` : undefined;
}
