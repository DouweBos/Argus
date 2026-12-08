import type { ProjectColor } from "@argus/remote-protocol";
import { useSyncExternalStore } from "react";

/**
 * The project-accent palette's keys, in the order a path's hash indexes them.
 * Each resolves to a `--project-accent-<key>` token with a light and dark shade.
 */
export const PROJECT_COLORS = [
  "blue",
  "violet",
  "teal",
  "amber",
  "red",
  "orange",
  "green",
  "pink",
  "cyan",
  "yellow",
] as const satisfies readonly ProjectColor[];
export type ProjectColorKey = ProjectColor;

export const PROJECT_COLOR_LABELS: Record<ProjectColorKey, string> = {
  blue: "Blue",
  violet: "Violet",
  teal: "Teal",
  amber: "Amber",
  red: "Red",
  orange: "Orange",
  green: "Green",
  pink: "Pink",
  cyan: "Cyan",
  yellow: "Yellow",
};

/** FNV-1a 32-bit hash — small, fast, no deps, good enough for color buckets. */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash =
      (hash +
        ((hash << 1) +
          (hash << 4) +
          (hash << 7) +
          (hash << 8) +
          (hash << 24))) >>>
      0;
  }

  return hash >>> 0;
}

/** A known palette key, or undefined for one from a newer host. */
export function asProjectColor(
  value: string | null | undefined,
): ProjectColorKey | undefined {
  return PROJECT_COLORS.find((c) => c === value);
}

/** The colour a path's hash picks, before any override. */
export function projectColorKey(path: string): ProjectColorKey {
  return path ? PROJECT_COLORS[fnv1a(path) % PROJECT_COLORS.length] : "blue";
}

/** A palette key's CSS colour, which follows the theme. */
export function projectColorVar(color: ProjectColorKey): string {
  return `var(--project-accent-${color})`;
}

// Picked colours, by path: the host's, pushed in by the app.
let overrides: ReadonlyMap<string, ProjectColorKey> = new Map();
const listeners = new Set<() => void>();

/** Replace the picked colours; every `useProjectAccent` re-renders. */
export function setProjectColorOverrides(
  colors: Iterable<[string, ProjectColorKey]>,
): void {
  const next = new Map(colors);
  if (
    next.size === overrides.size &&
    [...next].every(([k, v]) => overrides.get(k) === v)
  ) {
    return;
  }
  overrides = next;
  for (const listener of listeners) {
    listener();
  }
}

/** A path's colour key: the picked one, else its hash. */
export function resolveProjectColor(path: string): ProjectColorKey {
  return overrides.get(path) ?? projectColorKey(path);
}

/** A project's accent as a CSS colour, honouring a picked colour. */
export function projectAccent(path: string): string {
  return projectColorVar(resolveProjectColor(path));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

const snapshot = () => overrides;

/** `projectAccent`, re-rendering when a picked colour changes. */
export function useProjectAccent(path: string | undefined): string | undefined {
  useSyncExternalStore(subscribe, snapshot, snapshot);

  return path ? projectAccent(path) : undefined;
}
