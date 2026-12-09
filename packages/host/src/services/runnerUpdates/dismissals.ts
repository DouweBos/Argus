import { compareVersions } from "./version";

export type Dismissals = Record<string, string>;

/** Hidden while the newest version is one the user already dismissed, or older. */
export function isDismissed(
  dismissed: Dismissals,
  runnerId: string,
  latest: string,
): boolean {
  const version = dismissed[runnerId];

  return version !== undefined && compareVersions(latest, version) <= 0;
}

/** Remembers the newest version dismissed, so an older one can't unhide a newer. */
export function withDismissal(
  dismissed: Dismissals,
  runnerId: string,
  version: string,
): Dismissals {
  const current = dismissed[runnerId];
  if (current !== undefined && compareVersions(current, version) >= 0) {
    return dismissed;
  }

  return { ...dismissed, [runnerId]: version };
}
