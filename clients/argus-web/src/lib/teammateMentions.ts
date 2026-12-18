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

/** `text` split around each known `@handle`, in order; unknown handles stay text. */
export function splitTeammateMentions<T>(
  text: string,
  teammates: ReadonlyMap<string, T>,
): MentionSegment<T>[] {
  if (teammates.size === 0 || !text.includes("@")) {
    return [{ kind: "text", text }];
  }
  const segments: MentionSegment<T>[] = [];
  let last = 0;
  for (const match of text.matchAll(HANDLE_TOKEN)) {
    const handle = match[1]!;
    const teammate = teammates.get(handle);
    if (teammate === undefined) {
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
