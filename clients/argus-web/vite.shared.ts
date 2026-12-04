import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseChangelog, type Release } from "./src/changelog/releases";

/**
 * Build-time constants both bundles share. `VITE_POSTHOG_KEY` /
 * `VITE_POSTHOG_HOST` win; `POSTHOG_KEY` / `POSTHOG_HOST` (the host's, which CI
 * sets) are accepted too, as `build-host.mjs` does. Neither is a secret: a
 * PostHog project key only lets you send events.
 */
export function webDefines(): Record<string, string> {
  const root = JSON.parse(
    readFileSync(resolve(__dirname, "../../package.json"), "utf8"),
  ) as { version: string };

  return {
    __ARGUS_VERSION__: JSON.stringify(root.version),
    "import.meta.env.VITE_POSTHOG_KEY": JSON.stringify(
      process.env.VITE_POSTHOG_KEY ?? process.env.POSTHOG_KEY ?? "",
    ),
    "import.meta.env.VITE_POSTHOG_HOST": JSON.stringify(
      process.env.VITE_POSTHOG_HOST ?? process.env.POSTHOG_HOST ?? "",
    ),
  };
}

/** `vX.Y.Z` → its commit's date, for changelog headings that carry none. */
function tagDates(): Map<string, string> {
  try {
    const out = execFileSync(
      "git",
      [
        "for-each-ref",
        "refs/tags/v*",
        "--format=%(refname:short) %(*committerdate:short) %(committerdate:short)",
      ],
      { cwd: __dirname, encoding: "utf8" },
    );

    return new Map(
      out
        .split("\n")
        .map((line) => line.split(" ").filter(Boolean))
        .filter((parts) => parts.length >= 2)
        .map(([tag, date]) => [tag, date]),
    );
  } catch {
    return new Map();
  }
}

/** The repo's production releases, newest first, as the changelog page and the landing show them. */
export function repoReleases(): Release[] {
  return parseChangelog(
    readFileSync(resolve(__dirname, "../../CHANGELOG.md"), "utf8"),
    tagDates(),
  );
}
