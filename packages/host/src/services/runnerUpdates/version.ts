/** A dotted version with an optional prerelease: `2.1.340`, `0.46.0-alpha.3`. */
export interface ParsedVersion {
  parts: number[];
  prerelease: string[];
}

const VERSION = /(\d+(?:\.\d+){1,3})(?:-([0-9A-Za-z.-]+))?/;

/** The first version in a CLI's `--version` output (`2.1.333 (Claude Code)`, `codex-cli 0.46.0`). */
export function extractVersion(output: string): string | null {
  const match = VERSION.exec(output);
  if (!match) {
    return null;
  }

  return match[2] ? `${match[1]}-${match[2]}` : match[1]!;
}

export function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION.exec(version.trim().replace(/^v/i, ""));
  if (!match) {
    return null;
  }

  return {
    parts: match[1]!.split(".").map(Number),
    prerelease: match[2] ? match[2].split(".") : [],
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  // A release outranks any of its prereleases.
  if (a.length === 0 || b.length === 0) {
    return b.length - a.length;
  }
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined) {
      return x === undefined ? -1 : 1;
    }
    const nx = /^\d+$/.test(x) ? Number(x) : null;
    const ny = /^\d+$/.test(y) ? Number(y) : null;
    if (nx !== null && ny !== null) {
      if (nx !== ny) {
        return nx < ny ? -1 : 1;
      }
    } else if (nx !== null || ny !== null) {
      return nx !== null ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }

  return 0;
}

/** Negative when `a` is older, positive when newer; unparseable versions compare equal. */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) {
    return 0;
  }
  for (let i = 0; i < Math.max(pa.parts.length, pb.parts.length); i++) {
    const x = pa.parts[i] ?? 0;
    const y = pb.parts[i] ?? 0;
    if (x !== y) {
      return x < y ? -1 : 1;
    }
  }

  return comparePrerelease(pa.prerelease, pb.prerelease);
}

export function isNewer(latest: string, installed: string): boolean {
  return compareVersions(latest, installed) > 0;
}
