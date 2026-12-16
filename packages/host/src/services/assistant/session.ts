/**
 * The Argus assistant: one ongoing chat with an agent that knows the docs,
 * changes settings and drives the app. Each chat is its own folder, so the
 * runner's newest transcript there is the one to resume after a restart.
 */

import type { Session } from "../session/models";
import type {
  AssistantClient,
  AssistantSurface,
  OpenedAssistant,
} from "@argus/remote-protocol";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { writeJson } from "../automation/jsonFile";
import { getRunnerById } from "../llm/registry";
import { DEFAULT_RUNNER_ID } from "../session/models";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { macPreferenceEntries } from "./macPrefs";
import { buildAssistantPrompt } from "./prompt";
import { clearChanges } from "./undo";

export const ASSISTANT_SESSION_ID = "assistant";

interface AssistantState {
  chat_id: string;
  /** The kind of client that asked last; older clients filter on it. */
  client: AssistantClient | null;
  /** The paired device that asked last; `navigate` moves only that one. */
  device_id: string | null;
}

function assistantDir(): string {
  return path.join(argusHomeDir(), "assistant");
}

function statePath(): string {
  return path.join(assistantDir(), "assistant.json");
}

export function chatDir(chatId: string): string {
  return path.join(assistantDir(), "chats", chatId);
}

let cache: AssistantState | null = null;

function readState(): Partial<AssistantState> | null {
  try {
    return JSON.parse(
      fs.readFileSync(statePath(), "utf8"),
    ) as Partial<AssistantState>;
  } catch {
    return null;
  }
}

function state(): AssistantState {
  if (!cache) {
    const stored = readState();
    cache = {
      chat_id: stored?.chat_id || crypto.randomUUID(),
      client: stored?.client ?? null,
      device_id: stored?.device_id ?? null,
    };
  }

  return cache;
}

function saveState(next: AssistantState): void {
  cache = next;
  writeJson(statePath(), next);
}

/** Test seam. */
export function resetAssistantCache(): void {
  cache = null;
}

export function assistantAgentId(chatId = state().chat_id): string {
  return `assistant-${chatId}`;
}

/** The client the user last spoke to the assistant from. */
export function assistantClient(): AssistantClient | null {
  return state().client;
}

/** The device the user last spoke to the assistant from, if known. */
export function assistantDeviceId(): string | null {
  return state().device_id;
}

/** What kind of client each device opened the chat as, to name an asker's kind. */
const clientOfDevice = new Map<string, AssistantClient>();

function noteAsker(deviceId: string, client: AssistantClient | null): void {
  const current = state();
  if (current.device_id !== deviceId || current.client !== client) {
    saveState({ ...current, device_id: deviceId, client });
  }
}

/** A message reached the assistant from `deviceId`: navigation goes back there. */
export function noteAssistantMessage(
  agentId: string,
  deviceId: string | null,
): void {
  if (!deviceId || agentId !== assistantAgentId()) {
    return;
  }
  noteAsker(deviceId, clientOfDevice.get(deviceId) ?? state().client);
}

/** Whether `sessionId` is the assistant's — the gate for its own MCP tools. */
export function isAssistantSession(sessionId: string | null | undefined) {
  return appState.sessions.get(sessionId ?? "")?.kind === "assistant";
}

function buildSession(chatId: string): Session {
  const dir = chatDir(chatId);

  return {
    id: ASSISTANT_SESSION_ID,
    kind: "assistant",
    branch: "",
    display_name: "Argus Assistant",
    description: "",
    path: dir,
    repo_root: dir,
    status: "ready",
    env_index: null,
    base_branch: null,
    runner_id: DEFAULT_RUNNER_ID,
    model: loadAppSettings().assistant_model?.trim() || null,
  };
}

function ensureSession(chatId: string): Session {
  const existing = appState.sessions.get(ASSISTANT_SESSION_ID);
  if (existing && existing.path === chatDir(chatId)) {
    // Settings → Assistant model applies the next time its agent starts.
    existing.model = buildSession(chatId).model;

    return existing;
  }
  fs.mkdirSync(chatDir(chatId), { recursive: true });
  const session = buildSession(chatId);
  appState.sessions.set(session.id, session);
  emitHostEvent("session:created", { ...session });

  return session;
}

/**
 * The assistant's session for an agent the daemon kept through a host
 * restart, so it's taken back rather than stopped; null for an older chat.
 */
export function restoreAssistantSession(repoRoot: string): Session | null {
  const chatId = state().chat_id;

  return repoRoot === chatDir(chatId) ? ensureSession(chatId) : null;
}

/** The assistant's chat, its agent running or paused and ready for a message. */
export async function openAssistant(
  client: AssistantClient,
  surface: AssistantSurface,
  deviceId: string | null = null,
): Promise<OpenedAssistant> {
  if (deviceId) {
    clientOfDevice.set(deviceId, client);
    noteAsker(deviceId, client);
  } else if (state().client !== client) {
    saveState({ ...state(), client });
  }
  const current = state();
  const session = ensureSession(current.chat_id);
  const agentId = assistantAgentId(current.chat_id);
  // Boot may still be taking back the agent a previous host left running.
  const { agentsReattached } = await import("../agent/reattach");
  await agentsReattached();
  // The agent is registered before its start returns; wait that start out too.
  if (!appState.agents.has(agentId) || starting.has(agentId)) {
    await startOnce(session, agentId);
  }
  telemetryCapture("assistant_opened", { surface, platform: client });

  return { agent_id: agentId, session_id: session.id };
}

/** Leave the chat behind and start a fresh one. */
export async function resetAssistant(
  client: AssistantClient,
  deviceId: string | null = null,
): Promise<OpenedAssistant> {
  await stopAssistant();
  saveState({ chat_id: crypto.randomUUID(), client, device_id: deviceId });
  clearChanges();

  return openAssistant(client, "panel", deviceId);
}

async function stopAssistant(): Promise<void> {
  const agentId = assistantAgentId();
  if (appState.agents.has(agentId)) {
    const { stopAgent } = await import("../agent/agentService");
    await stopAgent(agentId);
  }
  if (appState.sessions.delete(ASSISTANT_SESSION_ID)) {
    emitHostEvent("session:deleted", ASSISTANT_SESSION_ID);
  }
}

/** Two clients (or the panel and its chat) opening at once must share one start. */
const starting = new Map<string, Promise<void>>();

function startOnce(session: Session, agentId: string): Promise<void> {
  let pending = starting.get(agentId);
  if (!pending) {
    pending = startAssistantAgent(session, agentId).finally(() =>
      starting.delete(agentId),
    );
    starting.set(agentId, pending);
  }

  return pending;
}

async function startAssistantAgent(
  session: Session,
  agentId: string,
): Promise<void> {
  const runner = getRunnerById(DEFAULT_RUNNER_ID);
  const resumeRef =
    (await runner?.latestTranscriptRef?.(session.path ?? "")) ?? undefined;
  // Lazy: the agent service imports the MCP server, which imports this.
  const { startAgent } = await import("../agent/agentService");
  const agent = await startAgent(
    session.id,
    session.model ?? undefined,
    "default",
    resumeRef,
    await buildAssistantPrompt(macPreferenceEntries()),
    undefined,
    undefined,
    undefined,
    agentId,
    undefined,
    false,
  );
  emitHostEvent("agent:started", {
    agent_id: agent.agent_id,
    session_id: agent.session_id,
    status: agent.status,
    permission_mode: "default",
    parent_agent_id: agent.parent_agent_id,
    created_at: agent.created_at,
    model: agent.model,
  });
}
