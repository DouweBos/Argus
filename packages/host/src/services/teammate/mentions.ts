/**
 * `@handle` in a chat message: which teammates it names, and the note that
 * tells the agent so, so `@reviewer` is asked with `ask_teammate` instead of
 * looked for as a file. See spec/composites/teammate-mentions.md.
 */

import type { Teammate } from "./models";
import { existsSync } from "node:fs";
import path from "node:path";
import { appState } from "../../state";
import { automationSessionAutonomy } from "../automation/sessionOwner";
import { closestTeammate } from "../slack/routing";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { isFrontDeskId } from "./frontDeskId";
import { teammateCache } from "./registry";
import { teammatesActive } from "./settings";
import { teammateThreadForSession } from "./threadSessions";

/**
 * An `@token` that starts a word and could be a handle: lowercase letters,
 * digits and `-`, not followed by `/` or a `.` that goes on (`@reviewer.md`,
 * `@docs/x`), so paths stay files. A sentence's closing `.` still ends it.
 */
const HANDLE_TOKEN =
  /(?<![^\s([{"'`])@([a-z0-9][a-z0-9-]{0,31})(?![a-zA-Z0-9_/-]|\.[^\s])/g;

/** Every handle-shaped `@token` in `text`, in order, without repeats. */
export function handleTokens(text: string): string[] {
  return [...new Set([...text.matchAll(HANDLE_TOKEN)].map((m) => m[1]!))];
}

/**
 * The teammates `text` names by handle, as a user message records them, so a
 * handle still reads as a teammate after it's renamed or removed. Empty while
 * teammates are off.
 */
export function teammateMentionsOf(
  text: string,
): { handle: string; teammateId: string }[] {
  if (!teammatesActive() || !text.includes("@")) {
    return [];
  }
  const all = teammateCache();

  return handleTokens(text).flatMap((token) => {
    const teammate = all.find((t) => t.handle === token);

    return teammate ? [{ handle: token, teammateId: teammate.id }] : [];
  });
}

export interface MentionedTeammates {
  teammates: Teammate[];
  /** Tokens no teammate has and no file in the session is called. */
  unknown: { token: string; closest: Teammate | null }[];
}

/** The teammates `text` names, and the handle-shaped tokens that name nothing. */
export function mentionedTeammates(
  text: string,
  sessionPath: string | null,
): MentionedTeammates {
  if (!teammatesActive()) {
    return { teammates: [], unknown: [] };
  }
  const all = teammateCache();
  const teammates: Teammate[] = [];
  const unknown: MentionedTeammates["unknown"] = [];
  for (const token of handleTokens(text)) {
    const teammate = all.find((t) => t.handle === token);
    if (teammate) {
      teammates.push(teammate);
    } else if (!sessionPath || !existsSync(path.join(sessionPath, token))) {
      unknown.push({ token, closest: closestTeammate(token, all) });
    }
  }

  return { teammates, unknown };
}

/**
 * What the agent is told ahead of a message that mentions teammates, or null
 * when it mentions none. `selfId` is the teammate the agent speaks for, if any.
 */
export function teammateMentionNote(
  mentioned: MentionedTeammates,
  selfId: string | null = null,
): string | null {
  const lines: string[] = [];
  for (const t of mentioned.teammates) {
    const who = `@${t.handle} is the Argus teammate ${t.name}${t.tagline ? ` (${t.tagline})` : ""}`;
    lines.push(
      t.id === selfId
        ? `- ${who}: that is you.`
        : `- ${who}, not a file. To bring it in, ask it with \`ask_teammate\` (handle "${t.handle}"), say everything it needs since it can't see this chat, and use its answer in your reply.`,
    );
  }
  for (const { token, closest } of mentioned.unknown) {
    if (closest) {
      lines.push(
        `- No teammate is called @${token} and no file here is either; the closest teammate is @${closest.handle} (${closest.name}). Say so rather than guessing.`,
      );
    }
  }
  if (lines.length === 0) {
    return null;
  }

  return `<teammate-mentions>\nThe message below mentions Argus teammates:\n${lines.join("\n")}\n</teammate-mentions>`;
}

/** Which kind of chat a message went to, for telemetry. */
export type MentionSurface =
  | "assistant"
  | "front_desk"
  | "session"
  | "teammate";

function surfaceOf(sessionId: string): MentionSurface | null {
  const thread = teammateThreadForSession(sessionId);
  if (thread) {
    return isFrontDeskId(thread.teammateId) ? "front_desk" : "teammate";
  }
  // A session an automation started is its run's work, written by the playbook.
  if (automationSessionAutonomy(sessionId)) {
    return null;
  }
  const kind = appState.sessions.get(sessionId)?.kind;
  if (kind === "assistant") {
    return "assistant";
  }

  return kind === "automation_host" ? null : "session";
}

/**
 * The note to send ahead of a message to the agent in `sessionId`, or null.
 * Automation runs, and the sessions they start, get none: a playbook wrote it.
 */
export function mentionNoteForSession(
  sessionId: string,
  text: string,
): string | null {
  const surface = surfaceOf(sessionId);
  if (!surface || !text.includes("@")) {
    return null;
  }
  const session = appState.sessions.get(sessionId);
  // Only what the person wrote: a document attached to the message, or the
  // earlier message it replies to, isn't theirs.
  const typed = text
    .replace(/\n*<attached-document [^>]*>[\s\S]*?<\/attached-document>/g, "")
    .replace(
      /^Replying to (?:your earlier message|my earlier message|this earlier note):\n\n(?:>.*(?:\n|$))*\n?/,
      "",
    );
  const mentioned = mentionedTeammates(typed, session?.path ?? null);
  const thread = teammateThreadForSession(sessionId);
  const note = teammateMentionNote(mentioned, thread?.teammateId ?? null);
  if (note) {
    telemetryCapture("teammate_mentioned", {
      surface,
      resolved: mentioned.teammates.length > 0,
    });
  }

  return note;
}
