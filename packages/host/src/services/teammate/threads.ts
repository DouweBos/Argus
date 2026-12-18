/**
 * A teammate's conversations. Each thread is one agent in a neutral session
 * of its own folder, so the runner's newest transcript there is the thread's
 * — which is how a thread resumes after a restart with nothing else tracked.
 * The agent keeps the thread's id-derived agent id across restarts, so a
 * client holding it keeps working.
 */

import type { TeammateThreadFailure } from "./failure";
import type { Teammate } from "./models";
import type { Session } from "../session/models";
import { markdownToPlainText } from "@argus/client-core";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { info } from "@argus/host/logger";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { resolveHostAutonomy } from "../automation/autonomy";
import { readEnvelope, writeJson } from "../automation/jsonFile";
import { getRunnerById } from "../llm/registry";
import { resolveRunnerForSession } from "../llm/resolve";
import { ensureRepoRegistered } from "../mcp/projects";
import { DEFAULT_RUNNER_ID, sessionRunnerId } from "../session/models";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { teammateChatAutomation } from "./chatPolicy";
import { deleteTeammate, dutiesOf, requireTeammate } from "./manager";
import { teammateDir, teammateThreadsFilePath } from "./paths";
import { buildTeammatePrompt } from "./prompt";
import { threadRolloverTurns } from "./settings";
import {
  markIncomingUnread,
  recordThreadMessage,
  type StoredSlackPost,
  type TeammateSlackPost,
  type TeammateThreadAnchor,
  threadUnread,
  wirePosts,
} from "./threadActivity";
import {
  forgetThreadSession,
  onThreadMessage,
  registerThreadSession,
  type ThreadSessionRef,
  threadSessionId,
} from "./threadSessions";

const SCHEMA_VERSION = 1;
/** Threads kept per teammate; the oldest archived ones go first. */
export const MAX_THREADS_PER_TEAMMATE = 200;
const THREAD_TITLE_MAX_CHARS = 80;

export type ThreadSurface = ThreadSessionRef["surface"];

export interface TeammateThread {
  id: string;
  teammate_id: string;
  /** Where it started: the app, Slack, a Linear comment, or another teammate. */
  surface: ThreadSurface;
  /** The first thing the user said, trimmed. Shown in the thread list only. */
  title: string;
  /** Stable across restarts; the live agent, when one runs, has this id. */
  agent_id: string;
  created_at: number;
  last_opened_at: number;
  /** Either side last said something; the list is ordered by it. */
  last_message_at?: number;
  /** What was said last, either side, plain text; the teammates list previews it. */
  last_message?: string;
  archived: boolean;
  /** Why the last turn stopped short; cleared when the next one starts. */
  failure?: TeammateThreadFailure | null;
  /** The teammate's one chat: what the app opens and where duty reports land. */
  main?: boolean;
  /** The message that started it, which it hangs under in the conversation. */
  anchor?: TeammateThreadAnchor | null;
  /** Messages after the anchor, either way. */
  reply_count?: number;
  /** Something came in that nobody has read; the thread session's unread. */
  unread?: boolean;
  /** What the teammate posted into its Slack thread, oldest first. */
  slack_posts?: TeammateSlackPost[];
}

/** What the host keeps beside the wire shape, to notice an unfinished turn. */
export interface StoredThread extends TeammateThread {
  /** A turn started and hasn't ended; survives a host crash. */
  inflight_since?: number | null;
  /** Restarts that picked this turn back up; reset once a turn ends. */
  auto_resumes?: number;
  /** The chat this one took over from, for a runner that can't compact its own. */
  carried_over?: string | null;
  slack_posts?: StoredSlackPost[];
}

function toWire(thread: StoredThread): TeammateThread {
  const {
    inflight_since: _inflight,
    auto_resumes: _autoResumes,
    carried_over: _carriedOver,
    ...wire
  } = thread;

  return {
    ...wire,
    title: threadTitle(thread.title),
    main: thread.id === mainThread(thread.teammate_id)?.id,
    anchor: thread.anchor ?? legacyAnchor(thread),
    reply_count: thread.reply_count ?? 0,
    unread: threadUnread(threadSessionId(thread.id)),
    slack_posts: wirePosts(thread.slack_posts),
  };
}

/** Threads from before anchors were kept hang under their title. */
function legacyAnchor(thread: StoredThread): TeammateThreadAnchor | null {
  return thread.title
    ? {
        text: thread.title,
        author: null,
        author_url: null,
        at: thread.created_at,
      }
    : null;
}

/**
 * The newest conversation started in the app. Earlier ones are where it left
 * off; Slack, Linear and handoff ones belong to where they were asked.
 */
function mainThread(teammateId: string): StoredThread | undefined {
  return threads()
    .filter(
      (t) =>
        t.teammate_id === teammateId && !t.archived && t.surface === "direct",
    )
    .reduce<StoredThread | undefined>(
      (newest, t) => (!newest || t.created_at > newest.created_at ? t : newest),
      undefined,
    );
}

let cache: StoredThread[] | null = null;

function threads(): StoredThread[] {
  cache ??= readEnvelope<StoredThread>(
    teammateThreadsFilePath(),
    "teammate-threads.json",
    "threads",
    SCHEMA_VERSION,
  );

  return cache;
}

/** Threads from before messages were timed fall back to when they were opened. */
function lastMessageAt(t: TeammateThread): number {
  return t.last_message_at ?? t.last_opened_at;
}

/** Newest message first, like a chat app. */
function byRecency(a: TeammateThread, b: TeammateThread): number {
  return lastMessageAt(b) - lastMessageAt(a);
}

/** Someone said something in the thread, so it moves to the top. */
export function touchThread(threadId: string, at: number = Date.now()): void {
  const thread = threads().find((t) => t.id === threadId);
  if (thread && at > lastMessageAt(thread)) {
    thread.last_message_at = at;
    persist();
  }
}

function persist(): void {
  const byTeammate = new Map<string, StoredThread[]>();
  for (const thread of threads()) {
    const list = byTeammate.get(thread.teammate_id) ?? [];
    list.push(thread);
    byTeammate.set(thread.teammate_id, list);
  }
  const keep = new Set<string>();
  for (const list of byTeammate.values()) {
    list
      .sort(
        (a, b) => Number(a.archived) - Number(b.archived) || byRecency(a, b),
      )
      .slice(0, MAX_THREADS_PER_TEAMMATE)
      .forEach((t) => keep.add(t.id));
  }
  cache = threads().filter((t) => keep.has(t.id));
  writeJson(teammateThreadsFilePath(), {
    version: SCHEMA_VERSION,
    threads: cache,
  });
  emitHostEvent("teammate_threads:changed", {});
}

/** The stored record, for the turn tracking in `./recovery` to update. */
export function threadRecord(threadId: string): StoredThread | null {
  return threads().find((t) => t.id === threadId) ?? null;
}

/** Threads a crash or restart left mid-turn. */
export function interruptedThreads(): StoredThread[] {
  return threads().filter((t) => !t.archived && t.inflight_since);
}

export function saveThreads(): void {
  persist();
}

/** Test seam. */
export function resetThreadCache(): void {
  cache = null;
}

export function threadDir(teammateId: string, threadId: string): string {
  return path.join(teammateDir(teammateId), "threads", threadId);
}

export function listThreads(teammateId: string): TeammateThread[] {
  requireTeammate(teammateId);

  return threads()
    .filter((t) => t.teammate_id === teammateId && !t.archived)
    .sort(byRecency)
    .map(toWire);
}

/** The pin applies only on the default runner. */
function pinnedAccount(runnerId: string, teammate: Teammate): string | null {
  return runnerId === DEFAULT_RUNNER_ID ? teammate.claude_account_id : null;
}

function threadSession(teammate: Teammate, thread: TeammateThread): Session {
  const dir = threadDir(teammate.id, thread.id);
  const appDefault = loadAppSettings().default_llm ?? undefined;
  const { runner, defaultModel } = resolveRunnerForSession({
    repoRoot: dir,
    explicit: { runner: teammate.runner, model: teammate.model },
    appDefault,
  });

  return {
    id: threadSessionId(thread.id),
    kind: "automation_host",
    branch: "",
    display_name: teammate.name,
    description: thread.title,
    path: dir,
    repo_root: dir,
    status: "ready",
    env_index: null,
    base_branch: null,
    runner_id: runner.id,
    model: defaultModel ?? appDefault?.model?.trim() ?? null,
    claude_account_id: pinnedAccount(runner.id, teammate),
  };
}

function ensureSession(teammate: Teammate, thread: TeammateThread): Session {
  const id = threadSessionId(thread.id);
  const existing = appState.sessions.get(id);
  if (existing) {
    return existing;
  }
  fs.mkdirSync(threadDir(teammate.id, thread.id), { recursive: true });
  const session = threadSession(teammate, thread);
  appState.sessions.set(id, session);
  registerThreadSession(id, teammate.id, thread.id, thread.surface);
  emitHostEvent("session:created", { ...session });

  return session;
}

export interface OpenedThread {
  thread: TeammateThread;
  agent_id: string;
  session_id: string;
}

function threadKind(options: {
  threadId?: string | null;
  fresh?: boolean;
}): "fresh" | "main" | "thread" {
  if (options.threadId) {
    return "thread";
  }

  return options.fresh ? "fresh" : "main";
}

/**
 * The thread to talk in — the teammate's main chat, a specific one, or a
 * fresh one — with its agent running or paused and ready for a message.
 */
/** Agent starts in flight, by agent id. */
const starting = new Map<string, Promise<boolean>>();

export async function openThread(
  teammateId: string,
  options: {
    threadId?: string | null;
    fresh?: boolean;
    surface?: ThreadSurface;
  } = {},
): Promise<OpenedThread> {
  const teammate = requireTeammate(teammateId);
  let thread: StoredThread | undefined;
  let carriedOver: string | null = null;
  if (options.threadId) {
    thread = threads().find(
      (t) => t.id === options.threadId && t.teammate_id === teammateId,
    );
    if (!thread) {
      throw `Thread not found: ${options.threadId}`;
    }
  } else if (!options.fresh) {
    thread = mainThread(teammateId);
    if (thread && outgrown(thread)) {
      carriedOver = await chatSoFar(thread);
      thread = undefined;
    }
  }

  const isNew = !thread;
  if (!thread) {
    const id = crypto.randomUUID();
    thread = {
      id,
      teammate_id: teammateId,
      surface: options.surface ?? "direct",
      title: "",
      agent_id: `teammate-${id}`,
      created_at: Date.now(),
      last_opened_at: Date.now(),
      last_message_at: Date.now(),
      archived: false,
      carried_over: carriedOver,
    };
    threads().push(thread);
  }
  thread.last_opened_at = Date.now();
  thread.archived = false;
  persist();

  const session = ensureSession(teammate, thread);
  let resumed = false;
  if (!appState.agents.has(thread.agent_id)) {
    // Opened twice at once (the Mac and Slack after a restart): one start, both wait on it.
    let start = starting.get(thread.agent_id);
    if (!start) {
      const agentId = thread.agent_id;
      start = startThreadAgent(teammate, thread, session).finally(() =>
        starting.delete(agentId),
      );
      starting.set(agentId, start);
    }
    resumed = await start;
  }
  telemetryCapture("teammate_thread_opened", {
    new_thread: isNew,
    resumed,
    kind: threadKind(options),
  });

  return {
    thread: toWire(thread),
    agent_id: thread.agent_id,
    session_id: session.id,
  };
}

/**
 * A runner that compacts its own context keeps one chat forever; any other
 * hands a long chat over to a fresh one.
 */
function outgrown(thread: StoredThread): boolean {
  const agent = appState.agents.get(thread.agent_id);
  if (!agent || !(agent.turnsCompleted >= threadRolloverTurns())) {
    return false;
  }
  const commands = agent.handle?.initializeResponse()?.commands ?? [];

  return !commands.some((c) => c.name === "compact");
}

const CARRY_OVER_TOKENS = 8_000;

/** What the fresh chat is told about the one it takes over from. */
async function chatSoFar(thread: StoredThread): Promise<string | null> {
  const [{ liveConversation }, { buildHistorySeed }] = await Promise.all([
    import("@argus/conversation/live"),
    import("../agent/runnerHandoff/seed"),
  ]);
  const agent = appState.agents.get(thread.agent_id);
  const messages = liveConversation(thread.agent_id)?.messages ?? [];
  if (!agent || messages.length === 0) {
    return null;
  }

  return (
    buildHistorySeed(messages, agent.runner.displayName, CARRY_OVER_TOKENS)
      .text || null
  );
}

/** Start the thread's agent, resuming its transcript when there is one. */
async function startThreadAgent(
  teammate: Teammate,
  thread: TeammateThread,
  session: Session,
): Promise<boolean> {
  for (const repoRoot of teammate.scope.repo_roots) {
    try {
      ensureRepoRegistered(repoRoot);
    } catch (e) {
      info(`teammate ${teammate.id}: skipping ${repoRoot}: ${String(e)}`);
    }
  }
  const runner = getRunnerById(sessionRunnerId(session));
  const resumeRef =
    (await runner?.latestTranscriptRef?.(session.path ?? "")) ?? undefined;
  const autonomy = resolveHostAutonomy(teammateChatAutomation(teammate));
  const permissionMode = autonomy === "propose" ? "plan" : "default";

  // Lazy: the agent service reaches back into the automation guards, which
  // read teammates — a module-scope import would close that cycle.
  const { startAgent } = await import("../agent/agentService");
  const agent = await startAgent(
    session.id,
    teammate.model ?? undefined,
    permissionMode,
    resumeRef,
    withCarryOver(
      buildTeammatePrompt(
        teammate,
        dutiesOf(teammate.id).map((d) => d.id),
        thread.surface,
      ),
      threadRecord(thread.id)?.carried_over,
    ),
    undefined,
    undefined,
    undefined,
    thread.agent_id,
    undefined,
    false,
  );
  emitHostEvent("agent:started", {
    agent_id: agent.agent_id,
    session_id: agent.session_id,
    status: agent.status,
    permission_mode: permissionMode,
    parent_agent_id: agent.parent_agent_id,
    created_at: agent.created_at,
    model: agent.model,
  });

  return resumeRef !== undefined;
}

function withCarryOver(prompt: string, carried: string | null | undefined) {
  return carried
    ? `${prompt}\n\n## Where you left off\n\nThis chat took over from a longer one with the user. What was said and done there:\n\n${carried}`
    : prompt;
}

onThreadMessage((threadId, text, from, sessionId) => {
  titleThread(threadId, text);
  const thread = threads().find((t) => t.id === threadId);
  if (!thread) {
    return;
  }
  keepLastMessage(thread, text);
  recordThreadMessage(thread, text, from, Date.now());
  persist();
  markIncomingUnread(thread, sessionId).catch(() => undefined);
});

/** Name a thread after the first thing said in it. */
export function titleThread(threadId: string, text: string): void {
  const thread = threads().find((t) => t.id === threadId);
  if (!thread || thread.title) {
    return;
  }
  thread.title = threadTitle(text);
  persist();
}

/** Remember what was said last; a reply with no text keeps the one before. */
function keepLastMessage(thread: StoredThread, text: string): boolean {
  const preview = threadTitle(text);
  if (!preview || preview === thread.last_message) {
    return false;
  }
  thread.last_message = preview;

  return true;
}

/** The teammate replied or a report landed: the card previews it. */
export function noteLastMessage(threadId: string, text: string): void {
  const thread = threads().find((t) => t.id === threadId);
  if (thread && keepLastMessage(thread, text)) {
    persist();
  }
}

/** Plain text, so every client's preview reads the same; also cleans titles stored before this. */
export function threadTitle(text: string): string {
  return markdownToPlainText(text).slice(0, THREAD_TITLE_MAX_CHARS).trimEnd();
}

export async function archiveThread(threadId: string): Promise<void> {
  const thread = threads().find((t) => t.id === threadId);
  if (!thread) {
    throw `Thread not found: ${threadId}`;
  }
  thread.archived = true;
  persist();
  const sessionId = threadSessionId(threadId);
  if (appState.agents.has(thread.agent_id)) {
    const { stopAgent } = await import("../agent/agentService");
    await stopAgent(thread.agent_id);
  }
  if (appState.sessions.delete(sessionId)) {
    emitHostEvent("session:deleted", sessionId);
  }
  forgetThreadSession(sessionId);
}

/** A teammate's thread records, for putting them back after a delete. */
export function storedThreadsOf(teammateId: string): StoredThread[] {
  return threads()
    .filter((t) => t.teammate_id === teammateId)
    .map((t) => ({ ...t }));
}

/** Put back thread records a delete removed, as they were before it. */
export function restoreThreads(list: StoredThread[]): void {
  const ids = new Set(list.map((t) => t.id));
  cache = [...threads().filter((t) => !ids.has(t.id)), ...list];
  persist();
}

/** Delete a teammate, stopping its conversations first. */
export async function deleteTeammateWithThreads(
  teammateId: string,
  keepDuties: boolean,
): Promise<void> {
  requireTeammate(teammateId);
  for (const thread of threads().filter((t) => t.teammate_id === teammateId)) {
    await archiveThread(thread.id);
  }
  cache = threads().filter((t) => t.teammate_id !== teammateId);
  persist();
  deleteTeammate(teammateId, keepDuties);
}

const ANSWER_TIMEOUT_MS = 20 * 60_000;

/**
 * Say something in a thread — a new one when `threadId` is null — and wait
 * for the answer to that turn. For surfaces that need a reply in hand: a
 * Linear comment, another teammate.
 */
export async function askTeammate(
  teammateId: string,
  ask: {
    threadId: string | null;
    surface: ThreadSurface;
    text: string;
    author: string;
    /** The Slack message or Linear comment the question came from. */
    authorUrl?: string;
    timeoutMs?: number;
  },
): Promise<{ threadId: string; agentId: string; answer: string | null }> {
  const opened = await openThread(teammateId, {
    threadId: ask.threadId,
    fresh: ask.threadId === null,
    surface: ask.surface,
  });
  const before = appState.agents.get(opened.agent_id)?.turnsCompleted ?? 0;
  const { submitAgentMessage } = await import("../agent/conversation/actions");
  await submitAgentMessage(opened.agent_id, {
    // Another agent asked: what it wrote is no person's mention.
    fromAgent: ask.surface === "handoff",
    text: ask.text,
    author: ask.author,
    authorUrl: ask.authorUrl,
  });

  return {
    threadId: opened.thread.id,
    agentId: opened.agent_id,
    answer: await nextAnswer(
      opened.agent_id,
      before,
      ask.timeoutMs ?? ANSWER_TIMEOUT_MS,
    ),
  };
}

/** The result of the first turn after `before`, or null on timeout. */
async function nextAnswer(
  agentId: string,
  before: number,
  timeoutMs: number,
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const agent = appState.agents.get(agentId);
    if (!agent) {
      return null;
    }
    if (agent.turnsCompleted > before && agent.status !== "running") {
      return agent.resultSummary?.result ?? null;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }

  return null;
}
