/**
 * The composer's `@`-mention picker, pure: what the token is, which rows it
 * lists and what picking one inserts. Search mode lists matching teammates,
 * then directories, then files; browse mode (a query with `/`, `~` or `.`)
 * lists one directory and never a teammate. See
 * spec/components/mention-picker.md and spec/composites/teammate-mentions.md.
 */

import type { MentionPickerItem } from "@argus/peacock";
import type { Teammate } from "@argus/remote-protocol";

export interface MentionContext {
  query: string;
  startIndex: number;
}

export const MAX_RESULTS = 12;
const MAX_DIRECTORIES = 6;
export const MAX_TEAMMATES = 4;

/** The `@token` the caret sits in, when its `@` starts a word. */
export function detectMention(
  value: string,
  cursorPos: number,
): MentionContext | null {
  const before = value.slice(0, cursorPos);
  const atIndex = before.lastIndexOf("@");
  if (atIndex === -1) {
    return null;
  }
  if (atIndex > 0 && !/\s/.test(before[atIndex - 1])) {
    return null;
  }
  const query = before.slice(atIndex + 1);
  if (/\s/.test(query)) {
    return null;
  }

  return { query, startIndex: atIndex };
}

export function isBrowseQuery(query: string): boolean {
  return query.includes("/") || query.startsWith("~") || query.startsWith(".");
}

export function splitBrowseQuery(query: string): {
  dirPath: string;
  filter: string;
} {
  const lastSlash = query.lastIndexOf("/");
  if (lastSlash === -1) {
    if (query === "~" || query === ".") {
      return { dirPath: query, filter: "" };
    }
    if (query.startsWith("~")) {
      return { dirPath: "~/", filter: query.slice(1).toLowerCase() };
    }

    return { dirPath: "./", filter: query.slice(1).toLowerCase() };
  }

  return {
    dirPath: query.slice(0, lastSlash + 1),
    filter: query.slice(lastSlash + 1).toLowerCase(),
  };
}

function fileBasename(filePath: string): string {
  const i = filePath.lastIndexOf("/");

  return i === -1 ? filePath : filePath.slice(i + 1);
}

function fileDirname(filePath: string): string {
  const i = filePath.lastIndexOf("/");

  return i === -1 ? "" : filePath.slice(0, i);
}

/** Exact 3, prefix 2, contains 1, else 0; case-insensitive. */
export function scoreMatch(candidate: string, lowerQuery: string): number {
  if (!lowerQuery) {
    return 0;
  }
  const lower = candidate.toLowerCase();
  if (lower === lowerQuery) {
    return 3;
  }
  if (lower.startsWith(lowerQuery)) {
    return 2;
  }
  if (lower.includes(lowerQuery)) {
    return 1;
  }

  return 0;
}

/** Every directory the files sit in, sorted. */
export function directoriesOf(files: string[]): string[] {
  const dirs = new Set<string>();
  for (const file of files) {
    let p = file;
    while (true) {
      const slash = p.lastIndexOf("/");
      if (slash === -1) {
        break;
      }
      p = p.slice(0, slash);
      if (dirs.has(p)) {
        break;
      }
      dirs.add(p);
    }
  }

  return Array.from(dirs).sort();
}

/** Teammates matching `query` by handle or name, best first, at most four. */
export function teammateItems(
  teammates: Teammate[],
  query: string,
): MentionPickerItem[] {
  const needle = query.toLowerCase();

  return teammates
    .map((teammate, offset) => ({
      teammate,
      offset,
      score: Math.max(
        scoreMatch(teammate.handle, needle),
        scoreMatch(teammate.name, needle),
      ),
    }))
    .filter((entry) => !needle || entry.score > 0)
    .sort((a, b) => b.score - a.score || a.offset - b.offset)
    .slice(0, MAX_TEAMMATES)
    .map(({ teammate }) => ({
      display: teammate.name,
      hint: `@${teammate.handle}${teammate.enabled ? "" : " · Paused"}`,
      isDir: false,
      teammate: {
        handle: teammate.handle,
        name: teammate.name,
        color: teammate.color,
        avatar: teammate.avatar,
      },
    }));
}

/** Search mode: teammates, then up to six directories, then files, twelve rows in all. */
export function searchItems(
  files: string[],
  directories: string[],
  teammates: Teammate[],
  query: string,
): MentionPickerItem[] {
  const mates = teammateItems(teammates, query);
  const limit = MAX_RESULTS - mates.length;
  const q = query.toLowerCase();
  const ranked = (paths: string[]) =>
    paths
      .filter((p) => p.toLowerCase().includes(q))
      .sort((a, b) => scoreMatch(fileBasename(b), q) - scoreMatch(fileBasename(a), q));
  const dirs: MentionPickerItem[] = ranked(directories)
    .slice(0, Math.min(MAX_DIRECTORIES, limit))
    .map((d) => ({ display: fileBasename(d), hint: fileDirname(d), isDir: true }));
  const rest: MentionPickerItem[] = ranked(files)
    .slice(0, Math.max(0, limit - dirs.length))
    .map((f) => ({ display: fileBasename(f), hint: fileDirname(f), isDir: false }));

  return [...mates, ...dirs, ...rest];
}

/** The full path a row stands for, or `@`'s target for a teammate. */
export function itemPath(
  item: MentionPickerItem,
  context: MentionContext,
): string {
  if (item.teammate) {
    return item.teammate.handle;
  }
  if (isBrowseQuery(context.query)) {
    const { dirPath } = splitBrowseQuery(context.query);

    return item.isLinkAction
      ? dirPath.replace(/\/+$/, "") || "/"
      : dirPath + item.display;
  }

  return item.hint ? `${item.hint}/${item.display}` : item.display;
}

/**
 * Picking a row rewrites the token. A directory drills in (`@path/`, picker
 * stays open); anything else inserts `@path ` and closes it. A file whose path
 * would read as a teammate's handle goes in as `@./path`, so it stays a file.
 */
export function applyItem(
  item: MentionPickerItem,
  context: MentionContext,
  text: string,
  handles: ReadonlySet<string>,
): { text: string; caret: number; drillsIn: boolean } {
  const before = text.slice(0, context.startIndex);
  const after = text.slice(context.startIndex + 1 + context.query.length);
  let path = itemPath(item, context);
  if (!item.teammate && handles.has(path)) {
    path = `./${path}`;
  }
  const drillsIn = item.isDir && !item.isLinkAction;
  const insertion = drillsIn ? `@${path}/` : `@${path} `;

  return {
    text: `${before}${insertion}${after}`,
    caret: before.length + insertion.length,
    drillsIn,
  };
}

/** The picker's heading: the browsed folder, else its first section. */
export function headerFor(
  context: MentionContext | null,
  items: MentionPickerItem[],
): string {
  if (context && isBrowseQuery(context.query)) {
    return splitBrowseQuery(context.query).dirPath;
  }

  return items[0]?.teammate ? "Teammates" : "Files";
}

/** The composer's placeholder: teammates join files once there are any to mention. */
export function mentionPlaceholder(
  hasTeammates: boolean,
  sendsOnEnter: boolean,
): string {
  const base = hasTeammates
    ? "Ask anything, @ for files and teammates, / for commands"
    : "Ask anything, @ for files, / for commands";

  return sendsOnEnter ? base : `${base} (⌘/Ctrl+Enter to send)`;
}
