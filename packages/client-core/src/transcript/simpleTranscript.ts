/**
 * A chat for people who don't read code: each turn's tool calls become one
 * friendly line ("Updated your app · Tried it on the iPhone"), the last image
 * the agent looked at, and any decision in plain words. The TS twin of
 * ArgusCore's `SimpleTranscript` and :core's `SimpleTranscript.kt`, with the same tests.
 */

import type {
  RemoteImageRef,
  RemoteMessage,
  RemoteToolCall,
} from "@argus/remote-protocol";
import { awaitsDecision, hasVisibleContent } from "./toolGroups";

export type SimpleStep =
  | { kind: "install" }
  | { kind: "try"; platform: "android" | "ios" | null }
  | { kind: "update" };

export type SimpleTranscriptItem =
  /** A call waiting on the user; `action` says what it would do, in plain words. */
  | {
      kind: "decision";
      id: string;
      message: RemoteMessage;
      call: RemoteToolCall;
      action: string;
    }
  /** The last image the agent looked at in the turn, usually its own screenshot of the result. */
  | { kind: "image"; id: string; imageId: string; image: RemoteImageRef }
  /** A user message, or an agent's words with its tool calls stripped. */
  | { kind: "message"; id: string; message: RemoteMessage }
  /** The turn's work as one line: what it's doing now, or up to two phrases once done. */
  | { kind: "steps"; id: string; working: boolean; labels: string[] };

const INSTALL =
  /\b(?:npx\s+expo\s+install|(?:npm|pnpm|yarn|bun)\s+(?:add|install|i)\s+\S|pod\s+install)/;
const DEVICE = /\b(?:conductor|simctl|adb|maestro)\b/;
const ANDROID = /\badb\b|emulator-\d+|android/i;
const IOS =
  /\bsimctl\b|\bios\b|iphone|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/i;

/** What a call did, in the user's terms; null for what they needn't hear about (reads, searches, checks). */
export function simpleStep(call: RemoteToolCall): SimpleStep | null {
  switch (call.name) {
    case "Edit":
    case "MultiEdit":
    case "Write":
    case "NotebookEdit":
      return { kind: "update" };
  }
  const command =
    call.name === "Bash" && typeof call.input.command === "string"
      ? call.input.command
      : null;
  if (command !== null && INSTALL.test(command)) {
    return { kind: "install" };
  }
  let device: string | null = null;
  if (call.name.toLowerCase().includes("conductor")) {
    device = JSON.stringify(call.input);
  } else if (command !== null && DEVICE.test(command)) {
    device = command;
  }
  if (device === null) {
    return null;
  }
  if (ANDROID.test(device)) {
    return { kind: "try", platform: "android" };
  }

  return { kind: "try", platform: IOS.test(device) ? "ios" : null };
}

function steps(calls: RemoteToolCall[]): SimpleStep[] {
  return calls.flatMap((call) => {
    const own = simpleStep(call);
    const children = (call.children ?? []).flatMap((c) =>
      c.kind === "tool_use" ? [c.tool_call] : [],
    );

    return [...(own ? [own] : []), ...steps(children)];
  });
}

function where(platforms: Set<string>): string {
  if (platforms.has("ios") && platforms.has("android")) {
    return "on the iPhone and Android";
  }
  if (platforms.has("android")) {
    return "on Android";
  }

  return platforms.has("ios") ? "on the iPhone" : "on the phone";
}

/** "Updated your app", "Tried it on the iPhone": at most two, nothing for a turn that only looked around. */
export function simpleDoneLabels(done: SimpleStep[]): string[] {
  const labels: string[] = [];
  if (done.some((s) => s.kind === "install")) {
    labels.push("Added a new building block");
  } else if (done.some((s) => s.kind === "update")) {
    labels.push("Updated your app");
  }
  const tried = done.filter((s) => s.kind === "try");
  if (tried.length > 0) {
    const platforms = new Set(
      tried.flatMap((s) =>
        s.kind === "try" && s.platform ? [s.platform] : [],
      ),
    );
    labels.push(`Tried it ${where(platforms)}`);
  }

  return labels;
}

/** What the agent is at right now, from its latest step. */
export function simpleWorkingLabel(latest: SimpleStep | undefined): string {
  switch (latest?.kind) {
    case "update":
      return "Updating your app";
    case "install":
      return "Adding a new building block";
    case "try":
      return `Trying it ${where(new Set(latest.platform ? [latest.platform] : []))}`;
    default:
      return "Working on your app";
  }
}

/** What a waiting call would do, to ask for it in plain words. */
export function simpleDecisionAction(call: RemoteToolCall): string {
  switch (simpleStep(call)?.kind) {
    case "update":
      return "change your app";
    case "install":
      return "add a new building block";
    case "try":
      return "try your app on the phone";
    default:
      return "take the next step";
  }
}

/** A tool result's image block as a plain ref, its `type` tag dropped. */
export function imageRefOf(block: RemoteImageRef): RemoteImageRef {
  return {
    image_id: block.image_id,
    media_type: block.media_type,
    ...(block.sha256 ? { sha256: block.sha256 } : {}),
    ...(block.bytes != null ? { bytes: block.bytes } : {}),
    ...(block.width ? { width: block.width } : {}),
    ...(block.height ? { height: block.height } : {}),
  };
}

function lastImage(calls: RemoteToolCall[]): RemoteImageRef | null {
  let found: RemoteImageRef | null = null;
  for (const call of calls) {
    if (call.name === "Read") {
      for (const block of call.result_blocks) {
        if (block.type === "image") {
          found = imageRefOf(block);
        }
      }
    }
  }

  return found;
}

const hasText = (m: RemoteMessage) =>
  m.text_blocks.some((t) => t.trim() !== "");
const wordsOnly = (m: RemoteMessage): RemoteMessage =>
  m.tool_calls.length === 0 ? m : { ...m, tool_calls: [] };

function simpleTurn(
  turn: RemoteMessage[],
  working: boolean,
  pending: (call: RemoteToolCall) => boolean,
): SimpleTranscriptItem[] {
  const first = turn.findIndex((m) => m.tool_calls.length > 0);
  let last = turn.length - 1;
  while (last >= 0 && turn[last].tool_calls.length === 0) {
    last -= 1;
  }
  const said = (m: RemoteMessage): SimpleTranscriptItem[] =>
    hasText(m) || (m.images ?? []).length > 0
      ? [{ kind: "message", id: m.id, message: wordsOnly(m) }]
      : [];
  if (first < 0) {
    const items = turn.flatMap(said);

    return working
      ? [
          ...items,
          {
            kind: "steps",
            id: `steps-${turn[0]?.id ?? "new"}`,
            working,
            labels: [simpleWorkingLabel(undefined)],
          },
        ]
      : items;
  }
  const head = turn.slice(0, first);
  const work = turn.slice(first, last + 1);
  const calls = work.flatMap((m) => m.tool_calls);
  const done = steps(calls);
  // What it says between calls are its updates to the user: all of them show, with the work line after.
  const updates = work.flatMap(said);
  const labels = working
    ? [simpleWorkingLabel(done.at(-1))]
    : simpleDoneLabels(done);
  const id = `steps-${work[0].id}`;
  const image = lastImage(calls);

  return [
    ...head.flatMap(said),
    ...updates,
    ...(labels.length > 0
      ? [{ kind: "steps" as const, id, working, labels }]
      : []),
    ...work.flatMap((m) =>
      m.tool_calls.filter(pending).map(
        (call): SimpleTranscriptItem => ({
          kind: "decision",
          id: `decision-${call.id}`,
          message: m,
          call,
          action: simpleDecisionAction(call),
        }),
      ),
    ),
    ...(image
      ? [
          {
            kind: "image" as const,
            id: `image-${image.image_id}`,
            imageId: image.image_id,
            image,
          },
        ]
      : []),
    ...turn.slice(last + 1).flatMap(said),
  ];
}

/**
 * The chat as a non-developer reads it. `agentRunning` makes the newest turn's
 * line say what's happening; `pending` says which calls wait on the user.
 */
export function simpleTranscriptItems(
  messages: RemoteMessage[],
  agentRunning: boolean,
  pending: (call: RemoteToolCall) => boolean = awaitsDecision,
): SimpleTranscriptItem[] {
  const items: SimpleTranscriptItem[] = [];
  let turn: RemoteMessage[] = [];
  const flush = (latest: boolean) => {
    if (turn.length > 0 || (latest && agentRunning)) {
      items.push(...simpleTurn(turn, latest && agentRunning, pending));
    }
    turn = [];
  };
  for (const message of messages) {
    if (!hasVisibleContent(message)) {
      continue;
    }
    if (message.role === "assistant") {
      turn.push(message);
    } else {
      flush(false);
      items.push({ kind: "message", id: message.id, message });
    }
  }
  flush(true);

  return items;
}
