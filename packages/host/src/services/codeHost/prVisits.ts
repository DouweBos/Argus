/**
 * When this host last showed each pull request, so the next look can mark
 * what's new since. Kept in `~/.argus/pull-request-visits.json`, newest 500.
 */

import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";

const MAX_ENTRIES = 500;
let visits: Record<string, string> | null = null;

function file(): string {
  return path.join(argusHomeDir(), "pull-request-visits.json");
}

function key(repo: string, number: number): string {
  return `${repo.toLowerCase()}#${number}`;
}

function load(): Record<string, string> {
  if (visits) {
    return visits;
  }
  try {
    visits = JSON.parse(fs.readFileSync(file(), "utf8")) as Record<
      string,
      string
    >;
  } catch {
    visits = {};
  }

  return visits;
}

export function lastVisit(repo: string, number: number): string | null {
  return load()[key(repo, number)] ?? null;
}

export function recordVisit(
  repo: string,
  number: number,
  at: Date = new Date(),
): void {
  const k = key(repo, number);
  // Re-inserted last, so the oldest looks are the ones dropped.
  const entries = Object.entries(load()).filter(([other]) => other !== k);
  entries.push([k, at.toISOString()]);
  visits = Object.fromEntries(entries.slice(-MAX_ENTRIES));
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(visits));
  } catch (err) {
    warn("[pull-request-visits] could not save", err);
  }
}

/** Test-only. */
export function resetVisits(): void {
  visits = null;
}
