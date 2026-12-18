/**
 * `@handle` in a message a person typed: a teammate's handle there becomes a
 * pill to its page instead of plain text. Same rule as the host's
 * (`services/teammate/mentions.ts`): a whole handle, starting a word, with no
 * `/` or `.` going on after it, so `@reviewer.md` and `@docs/x` stay files.
 * See spec/composites/teammate-mentions.md.
 */

const HANDLE_TOKEN =
  /(?<![^\s([{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])/g;

export type MentionSegment<T> =
  | { kind: "text"; text: string }
  | { kind: "teammate"; handle: string; teammate: T };

/** A teammate a sent message's `@handle` named, as the host recorded it. */
export interface RecordedMention {
  handle: string;
  teammate_id: string;
}

/**
 * Who each `@handle` in a sent message names. A handle the message recorded
 * names its teammate by id, so a rename follows it, and null once that
 * teammate is deleted (plain text, even if another teammate took the handle
 * since). Any other handle names whoever has it now.
 */
export function mentionTargets<T>(
  recorded: readonly RecordedMention[] | undefined,
  byHandle: ReadonlyMap<string, T>,
  byId: ReadonlyMap<string, T>,
): ReadonlyMap<string, T | null> {
  if (!recorded?.length) {
    return byHandle;
  }
  const targets = new Map<string, T | null>(byHandle);
  for (const mention of recorded) {
    targets.set(mention.handle, byId.get(mention.teammate_id) ?? null);
  }

  return targets;
}

/**
 * `text` split around each `@handle` naming a teammate, in order; unknown
 * handles, and those mapped to null (a deleted teammate), stay text.
 */
export function splitTeammateMentions<T>(
  text: string,
  teammates: ReadonlyMap<string, T | null>,
): MentionSegment<T>[] {
  if (teammates.size === 0 || !text.includes("@")) {
    return [{ kind: "text", text }];
  }
  const segments: MentionSegment<T>[] = [];
  let last = 0;
  for (const match of text.matchAll(HANDLE_TOKEN)) {
    const handle = match[1]!;
    const teammate = teammates.get(handle);
    if (teammate === undefined || teammate === null) {
      continue;
    }
    if (match.index > last) {
      segments.push({ kind: "text", text: text.slice(last, match.index) });
    }
    segments.push({ kind: "teammate", handle, teammate });
    last = match.index + match[0].length;
  }
  if (last < text.length || segments.length === 0) {
    segments.push({ kind: "text", text: text.slice(last) });
  }

  return segments;
}
