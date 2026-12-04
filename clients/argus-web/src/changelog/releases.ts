/**
 * The repo's CHANGELOG.md (changesets output) as public release notes:
 * production releases only, newest first, without changeset hashes or the
 * internal "Updated dependencies" bumps.
 */

export interface Release {
  version: string;
  /** `YYYY-MM-DD`, from the heading or the release's git tag. */
  date: string | null;
  /** Markdown: `### New` / `### Fixes` sections of bullets. */
  body: string;
}

export interface ReleaseCadence {
  /** Production releases in the last `days` days. */
  count: number;
  days: number;
  latest: { version: string; date: string | null } | null;
}

const HEADING = /^## (\d+\.\d+\.\d+(?:-[\w.]+)?)(?:\s*[-–—(]\s*(\d{4}-\d{2}-\d{2})\)?)?\s*$/;
const SECTION_LABELS: Record<string, string> = {
  "Major Changes": "Breaking changes",
  "Minor Changes": "New",
  "Patch Changes": "Fixes",
};

export function isPrerelease(version: string): boolean {
  return version.includes("-");
}

/** Drops hashes and dependency bumps, renames sections and removes ones left empty. */
export function cleanReleaseBody(body: string): string {
  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } | null = null;
  let skipping = false;
  for (const line of body.split("\n")) {
    const section = /^### (.+?)\s*$/.exec(line);
    if (section) {
      current = {
        title: SECTION_LABELS[section[1]] ?? section[1],
        lines: [],
      };
      sections.push(current);
      skipping = false;
      continue;
    }
    if (/^- Updated dependencies\b/.test(line)) {
      skipping = true;
      continue;
    }
    // A dependency bump's nested `  - @argus/peacock@x` lines.
    if (skipping && /^\s+- /.test(line)) {
      continue;
    }
    skipping = false;
    if (!current) {
      continue;
    }
    current.lines.push(line.replace(/^- [0-9a-f]{7,40}: /, "- "));
  }

  return sections
    .map((s) => ({ ...s, text: s.lines.join("\n").trim() }))
    .filter((s) => s.text !== "")
    .map((s) => `### ${s.title}\n\n${s.text}`)
    .join("\n\n");
}

/** Production releases, newest first. `tagDates` maps `vX.Y.Z` to a date for headings without one. */
export function parseChangelog(
  markdown: string,
  tagDates: ReadonlyMap<string, string>,
): Release[] {
  const releases: Release[] = [];
  let open: { version: string; date: string | null; lines: string[] } | null =
    null;
  const close = () => {
    if (open && !isPrerelease(open.version)) {
      const body = cleanReleaseBody(open.lines.join("\n"));
      if (body) {
        releases.push({ version: open.version, date: open.date, body });
      }
    }
  };
  for (const line of markdown.split("\n")) {
    const heading = HEADING.exec(line);
    if (heading) {
      close();
      open = {
        version: heading[1],
        date: heading[2] ?? tagDates.get(`v${heading[1]}`) ?? null,
        lines: [],
      };
    } else if (open) {
      open.lines.push(line);
    }
  }
  close();

  return releases.sort((a, b) => compareVersions(b.version, a.version));
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) {
      return pa[i] - pb[i];
    }
  }

  return 0;
}

export function releaseCadence(
  releases: readonly Release[],
  now: Date,
  days = 30,
): ReleaseCadence {
  const since = now.getTime() - days * 86_400_000;
  const count = releases.filter(
    (r) => r.date !== null && Date.parse(`${r.date}T23:59:59Z`) >= since,
  ).length;
  const latest = releases[0];

  return {
    count,
    days,
    latest: latest ? { version: latest.version, date: latest.date } : null,
  };
}

/** `2026-12-02` → `December 2, 2026`, independent of the build machine's locale. */
export function formatReleaseDate(date: string, month: "long" | "short" = "long"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month,
    day: "numeric",
    timeZone: "UTC",
  });
}

export function releaseAnchor(version: string): string {
  return `v${version.replace(/\./g, "-")}`;
}
