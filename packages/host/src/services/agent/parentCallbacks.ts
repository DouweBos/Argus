/**
 * Callbacks for agents that start other agents (`notify_parent`): when an armed
 * child stops, its parent gets a short note in its own chat instead of having
 * to block in `wait_for_agent`. An armed child calls back once per stop until
 * the parent disarms it; stops within a few seconds share one note.
 */

import { isAwaitingAnswerTool } from "@argus/conversation/prompts";
import { warn } from "@argus/host/logger";
import { appState } from "../../state";
import { isSecretRequestTool } from "../secretRequest/toolName";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { agentName } from "./agentName";
import { conversationOf, trackedEntry } from "./conversation/folded";
import { syncDurableMeta } from "./durable";
import { listQueue } from "./messageQueue";
import {
  type AnswerKind,
  type CallbackChild,
  type CallbackReason,
  callbackNoteText,
  gitStateLine,
} from "./parentCallbackNote";

/** How a note reaches the parent; installed by the host driver, which may import the agent service. */
export interface ParentCallbackSink {
  /** The runner-agnostic path `send_agent_message` uses; throws when the parent no longer runs. */
  send: (parentId: string, text: string) => void;
  /** The note in the parent's transcript, as a host note. */
  show: (parentId: string, text: string) => void;
  /** Settles once boot has taken back the agents it could. */
  reattached: () => Promise<unknown>;
}

let sink: ParentCallbackSink | null = null;

export function setParentCallbackSink(next: ParentCallbackSink | null): void {
  sink = next;
}

export const PARENT_CALLBACK_DEBOUNCE_MS = 5_000;
/** A steady trickle of stops still gets a note out. */
const MAX_DEBOUNCE_MS = 15_000;

interface Stop {
  childId: string;
  sessionId: string;
  name: string;
  reason: CallbackReason;
  answer?: { kind: AnswerKind; toolUseId: string };
}

interface Batch {
  stops: Map<string, Stop>;
  firstAt: number;
  timer: NodeJS.Timeout;
}

/** Stops waiting out the debounce, by parent. */
const batches = new Map<string, Batch>();
/** Stops ready for a parent that is mid-turn, by parent. */
const held = new Map<string, Map<string, Stop>>();
/** Children each parent is blocked on in a `wait_for_*` call, counted. */
const waits = new Map<string, Map<string, number>>();
const delivering = new Set<string>();
/** The prompt a child's settled stop was about, so its answer opens the next stop. */
const settledAnswers = new Map<string, string>();

type Action =
  | "merged"
  | "sent"
  | "skipped_parent_gone"
  | "skipped_read"
  | "skipped_waiting";

function record(action: Action, reason: CallbackReason): void {
  telemetryCapture("parent_callback", { action, reason });
}

/** Arm or disarm the callback; `undefined` keeps what the child had. */
export function armParentCallback(childId: string, on: boolean | undefined) {
  const child = appState.agents.get(childId);
  if (!child || on === undefined || child.notifyParent === on) {
    return;
  }
  child.notifyParent = on;
  if (!on) {
    dropStop(childId);
  }
  syncDurableMeta(childId);
}

function settle(childId: string, stop?: Stop): void {
  if (stop?.answer) {
    settledAnswers.set(childId, stop.answer.toolUseId);
  }
  const child = appState.agents.get(childId);
  if (child && !child.parentCallbackDone) {
    child.parentCallbackDone = true;
    syncDurableMeta(childId);
  }
}

/** The child is working again: its next stop is a new one, and any note about the last is stale. */
export function childRunning(childId: string): void {
  settledAnswers.delete(childId);
  const child = appState.agents.get(childId);
  if (child?.parentCallbackDone) {
    child.parentCallbackDone = false;
    syncDurableMeta(childId);
  }
  dropStop(childId);
}

/** A prompt the child waited on got its answer: a note about it is stale, and its next stop is new. */
export function childAnswered(childId: string, toolUseId: string): void {
  if (findStop(childId)?.answer?.toolUseId === toolUseId) {
    dropStop(childId);
  }
  if (settledAnswers.get(childId) !== toolUseId) {
    return;
  }
  settledAnswers.delete(childId);
  const child = appState.agents.get(childId);
  if (child?.parentCallbackDone) {
    child.parentCallbackDone = false;
    syncDurableMeta(childId);
  }
}

function answerKind(toolName: string): AnswerKind {
  if (isSecretRequestTool(toolName)) {
    return "secret";
  }
  if (toolName === "ExitPlanMode") {
    return "plan";
  }

  return toolName === "AskUserQuestion" ? "question" : "permission";
}

export function childNeedsAnswer(
  childId: string,
  toolUseId: string,
  toolName: string,
): void {
  childStopped(childId, "needs_answer", {
    kind: answerKind(toolName),
    toolUseId,
  });
}

export function childStopped(
  childId: string,
  reason: CallbackReason,
  answer?: Stop["answer"],
): void {
  const child = appState.agents.get(childId);
  const parentId = child?.parentAgentId;
  if (!child?.notifyParent || !parentId || child.parentCallbackDone) {
    return;
  }
  if (reason === "idle" && child.turnsCompleted === 0) {
    return;
  }
  const stop: Stop = {
    childId,
    sessionId: child.sessionId,
    name: agentName(childId, child.sessionId),
    reason,
    answer,
  };
  if (isWaitingOn(parentId, childId)) {
    settle(childId, stop);
    record("skipped_waiting", reason);

    return;
  }
  held.get(parentId)?.delete(childId);
  const batch = batches.get(parentId);
  const now = Date.now();
  if (batch) {
    clearTimeout(batch.timer);
    batch.stops.set(childId, stop);
  }
  const firstAt = batch?.firstAt ?? now;
  const wait = Math.max(
    0,
    Math.min(PARENT_CALLBACK_DEBOUNCE_MS, firstAt + MAX_DEBOUNCE_MS - now),
  );
  batches.set(parentId, {
    stops: batch?.stops ?? new Map([[childId, stop]]),
    firstAt,
    timer: setTimeout(() => {
      flush(parentId).catch((e: unknown) => {
        warn(`[parent-callback] ${parentId}: ${String(e)}`);
      });
    }, wait),
  });
}

function findStop(childId: string): Stop | undefined {
  for (const group of [...batches.values()].map((b) => b.stops)) {
    if (group.has(childId)) {
      return group.get(childId);
    }
  }
  for (const group of held.values()) {
    if (group.has(childId)) {
      return group.get(childId);
    }
  }

  return undefined;
}

function dropStop(childId: string): Stop | undefined {
  let dropped: Stop | undefined;
  for (const [parentId, batch] of batches) {
    dropped ??= batch.stops.get(childId);
    batch.stops.delete(childId);
    if (batch.stops.size === 0) {
      clearTimeout(batch.timer);
      batches.delete(parentId);
    }
  }
  for (const group of held.values()) {
    dropped ??= group.get(childId);
    group.delete(childId);
  }

  return dropped;
}

/** Whether the stop still holds: a child that went back to work, or got its answer, has nothing to report. */
function stillStopped(stop: Stop): boolean {
  const child = appState.agents.get(stop.childId);
  if (stop.reason === "error" || stop.reason === "stopped" || !child) {
    return true;
  }
  if (stop.reason === "idle") {
    return child.status === "idle" && child.inflightPrompts === 0;
  }
  const id = stop.answer?.toolUseId ?? "";
  if (appState.agentPendingPermissions.get(stop.childId)?.has(id)) {
    return true;
  }
  const call = conversationOf(stop.childId)
    .messages.flatMap((m) => m.toolCalls)
    .find((c) => c.id === id);

  return Boolean(
    call && isAwaitingAnswerTool(call.name) && call.result === undefined,
  );
}

function parentRuns(parentId: string): boolean {
  const parent = appState.agents.get(parentId);

  return Boolean(
    parent && parent.status !== "stopped" && parent.status !== "error",
  );
}

/** Idle with nothing in flight or queued: a note now starts a turn rather than joining one. */
function parentFree(parentId: string): boolean {
  const parent = appState.agents.get(parentId);

  return Boolean(
    parent &&
    parent.status === "idle" &&
    parent.inflightPrompts === 0 &&
    !trackedEntry(parentId)?.inflight &&
    listQueue(parentId).length === 0,
  );
}

async function flush(parentId: string): Promise<void> {
  const batch = batches.get(parentId);
  batches.delete(parentId);
  if (!batch) {
    return;
  }
  // A parent coming back from a restart may not be listed yet.
  await sink?.reattached();
  const ready = held.get(parentId) ?? new Map<string, Stop>();
  for (const stop of batch.stops.values()) {
    if (!stillStopped(stop)) {
      continue;
    }
    if (isWaitingOn(parentId, stop.childId)) {
      settle(stop.childId, stop);
      record("skipped_waiting", stop.reason);
      continue;
    }
    ready.set(stop.childId, stop);
  }
  if (ready.size > 0) {
    held.set(parentId, ready);
  }
  await deliver(parentId);
}

/** Send what is held for `parentId`, if it is free; otherwise it waits for `parentFreed`. */
async function deliver(parentId: string): Promise<void> {
  const ready = held.get(parentId);
  if (!ready?.size || delivering.has(parentId) || !sink) {
    return;
  }
  if (!parentRuns(parentId)) {
    parentGone(parentId);

    return;
  }
  if (!parentFree(parentId)) {
    return;
  }
  delivering.add(parentId);
  try {
    const stops = [...ready.values()];
    const children: CallbackChild[] = await Promise.all(
      stops.map(async (s) => ({
        agentId: s.childId,
        sessionId: s.sessionId,
        name: s.name,
        reason: s.reason,
        answer: s.answer?.kind,
        git: await gitStateLine(s.sessionId),
      })),
    );
    // Read or restarted while git ran.
    const still = children.filter((c) => ready.has(c.agentId));
    if (still.length === 0 || !parentFree(parentId)) {
      return;
    }
    held.delete(parentId);
    const text = callbackNoteText(still);
    try {
      sink.send(parentId, text);
    } catch {
      held.set(parentId, ready);
      parentGone(parentId);

      return;
    }
    sink.show(parentId, text);
    still.forEach((c, i) => {
      settle(c.agentId, ready.get(c.agentId));
      record(i === 0 ? "sent" : "merged", c.reason);
    });
  } finally {
    delivering.delete(parentId);
  }
}

/** The parent's turn ended with nothing queued: what was held for it goes out. */
export function parentFreed(parentId: string): void {
  deliver(parentId).catch((e: unknown) => {
    warn(`[parent-callback] ${parentId}: ${String(e)}`);
  });
}

/** The parent stopped: nothing it was owed is sent, and it is not resumed for it. */
export function parentGone(parentId: string): void {
  const batch = batches.get(parentId);
  if (batch) {
    clearTimeout(batch.timer);
    batches.delete(parentId);
  }
  const owed = [
    ...(batch?.stops.values() ?? []),
    ...(held.get(parentId)?.values() ?? []),
  ];
  held.delete(parentId);
  for (const stop of owed) {
    settle(stop.childId, stop);
    record("skipped_parent_gone", stop.reason);
  }
}

/** The parent read the child (`get_agent_result`, `read_agent_transcript`, a wait returned it). */
export function parentRead(parentId: string | null, childId: string): void {
  const child = appState.agents.get(childId);
  if (!parentId || child?.parentAgentId !== parentId) {
    return;
  }
  const dropped = dropStop(childId);
  if (dropped) {
    record("skipped_read", dropped.reason);
  }
  if (child.status !== "running" || dropped) {
    settle(childId, dropped);
  }
}

function isWaitingOn(parentId: string, childId: string): boolean {
  return (waits.get(parentId)?.get(childId) ?? 0) > 0;
}

/** The parent is blocked in a wait on these children until the returned release runs. */
export function parentWaiting(
  parentId: string | null,
  childIds: readonly string[],
): () => void {
  if (!parentId) {
    return () => undefined;
  }
  const mine = waits.get(parentId) ?? new Map<string, number>();
  waits.set(parentId, mine);
  for (const id of childIds) {
    mine.set(id, (mine.get(id) ?? 0) + 1);
  }

  return () => {
    for (const id of childIds) {
      const n = (mine.get(id) ?? 1) - 1;
      if (n > 0) {
        mine.set(id, n);
      } else {
        mine.delete(id);
      }
    }
    if (mine.size === 0 && waits.get(parentId) === mine) {
      waits.delete(parentId);
    }
  };
}

export function resetParentCallbacksForTests(): void {
  for (const batch of batches.values()) {
    clearTimeout(batch.timer);
  }
  batches.clear();
  held.clear();
  waits.clear();
  delivering.clear();
  settledAnswers.clear();
}
