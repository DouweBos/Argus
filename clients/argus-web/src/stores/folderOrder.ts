import type { ProjectFolder } from "../lib/protocol";

/**
 * The host's folder reorder, applied locally: `id` just before `beforeId`, or
 * last when that is null or unknown. Null when the order wouldn't change.
 */
export function reorderFolders(
  folders: ProjectFolder[],
  id: string,
  beforeId: string | null,
): ProjectFolder[] | null {
  const moving = folders.find((f) => f.id === id);
  if (!moving) {
    return null;
  }
  const rest = folders.filter((f) => f.id !== id);
  const at = rest.findIndex((f) => f.id === beforeId);
  const next =
    at < 0
      ? [...rest, moving]
      : [...rest.slice(0, at), moving, ...rest.slice(at)];

  return next.every((f, i) => f.id === folders[i].id) ? null : next;
}
