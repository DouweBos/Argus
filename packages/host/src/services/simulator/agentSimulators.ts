/**
 * Simulators a session's agents create (`conductor start-device --name …`,
 * `xcrun simctl create …`) are recorded as that session's, so they can be
 * deleted with its folder instead of piling up at 4–6 GB each.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { info, warn } from "@argus/host/logger";
import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";
import { bucketCount } from "../worktreeCleanup/summary";
import {
  type CreatedSimulator,
  forgetCreatedSimulator,
  loadCreatedSimulators,
  recordCreatedSimulator,
  sessionSimulators,
} from "./createdSimulators";
import { disconnectSimulator } from "./iosCapture";
import { localDeviceSource } from "./machineSource";
import { listSimulators } from "./simulatorList";

const CREATES_SIMULATOR =
  /\bsimctl\s+(?:create|clone)\b|\bconductor\b[^;&|\n]*\bstart-device\b/;
/** A device folder made this long before the command was seen still counts as its. */
const CLOCK_SLACK_MS = 5_000;

interface PendingCreate {
  agentId: string;
  sessionId: string;
  command: string;
  startedAt: number;
}

export interface AgentSimulatorDeps {
  list: () => Promise<{ udid: string; name: string }[]>;
  /** When the simulator's folder was made, or null when unknown. */
  bornAt: (udid: string) => number | null;
  now: () => number;
}

function deviceDir(udid: string): string {
  return path.join(
    os.homedir(),
    "Library/Developer/CoreSimulator/Devices",
    udid,
  );
}

const defaults: AgentSimulatorDeps = {
  list: listSimulators,
  bornAt: (udid) => {
    try {
      const stat = fs.statSync(deviceDir(udid));

      return stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.ctimeMs;
    } catch {
      return null;
    }
  },
  now: Date.now,
};

let deps = defaults;
const pending = new Map<string, PendingCreate>();

/** Test seam. */
export function setAgentSimulatorDeps(next: Partial<AgentSimulatorDeps>): void {
  deps = { ...defaults, ...next };
  pending.clear();
}

export function createsSimulator(command: string): boolean {
  return CREATES_SIMULATOR.test(command);
}

interface ToolUseBlock {
  type?: string;
  id?: string;
  name?: string;
  input?: { command?: unknown };
}

interface ToolResultBlock {
  type?: string;
  tool_use_id?: string;
  content?: unknown;
}

function resultText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((c) => (c as { text?: unknown }).text)
      .filter((t): t is string => typeof t === "string")
      .join("\n");
  }

  return "";
}

/** Watch an agent's stream for commands that create simulators. Cheap for every other line. */
export function observeSimulatorCreation(
  agentId: string,
  sessionId: string,
  line: string,
): Promise<void> | null {
  if (process.platform !== "darwin") {
    return null;
  }
  if (
    line.includes('"tool_use"') &&
    (line.includes("simctl") || line.includes("start-device"))
  ) {
    noteToolUses(agentId, sessionId, line);

    return null;
  }
  if (pending.size > 0 && line.includes('"tool_result"')) {
    return settleToolResults(line);
  }

  return null;
}

function noteToolUses(agentId: string, sessionId: string, line: string): void {
  let blocks: ToolUseBlock[];
  try {
    const parsed = JSON.parse(line) as {
      type?: string;
      message?: { content?: ToolUseBlock[] };
    };
    if (parsed.type !== "assistant") {
      return;
    }
    blocks = parsed.message?.content ?? [];
  } catch {
    return;
  }
  for (const block of blocks) {
    const command = block.input?.command;
    if (
      block.type === "tool_use" &&
      block.id &&
      typeof command === "string" &&
      createsSimulator(command)
    ) {
      pending.set(block.id, {
        agentId,
        sessionId,
        command,
        startedAt: deps.now(),
      });
    }
  }
}

async function settleToolResults(line: string): Promise<void> {
  let blocks: ToolResultBlock[];
  try {
    const parsed = JSON.parse(line) as {
      type?: string;
      message?: { content?: ToolResultBlock[] };
    };
    if (parsed.type !== "user" || !Array.isArray(parsed.message?.content)) {
      return;
    }
    blocks = parsed.message.content;
  } catch {
    return;
  }
  for (const block of blocks) {
    const create = block.tool_use_id ? pending.get(block.tool_use_id) : null;
    if (block.type !== "tool_result" || !create || !block.tool_use_id) {
      continue;
    }
    pending.delete(block.tool_use_id);
    await recordNewSimulators(create, resultText(block.content)).catch(
      (e: unknown) => warn(`[simulators] attributing a new one: ${String(e)}`),
    );
  }
}

/**
 * Only a simulator made since the command started, and named by it or in its
 * output: one a person or another session made meanwhile is never taken.
 */
async function recordNewSimulators(
  create: PendingCreate,
  output: string,
): Promise<void> {
  const session = appState.sessions.get(create.sessionId);
  if (!session) {
    return;
  }
  const known = new Set(loadCreatedSimulators().map((s) => s.udid));
  for (const device of await deps.list()) {
    if (known.has(device.udid)) {
      continue;
    }
    const born = deps.bornAt(device.udid);
    if (born === null || born < create.startedAt - CLOCK_SLACK_MS) {
      continue;
    }
    const named =
      create.command.includes(device.name) || output.includes(device.udid);
    if (!named) {
      continue;
    }
    recordCreatedSimulator({
      udid: device.udid,
      name: device.name,
      repo_root: session.repo_root,
      created_at: born,
      session_id: create.sessionId,
    });
    info(
      `[simulators] ${device.name} (${device.udid}) recorded for session ${create.sessionId}`,
    );
  }
}

/** Held by an agent outside `sessionId`: never deleted from under it. */
function heldElsewhere(udid: string, sessionId: string): boolean {
  for (const r of appState.simulatorReservations.values()) {
    const holder = appState.agents.get(r.agentId);
    if (r.udid === udid && holder && holder.sessionId !== sessionId) {
      return true;
    }
  }
  for (const agent of appState.agents.values()) {
    if (
      agent.sessionId !== sessionId &&
      agent.status !== "stopped" &&
      agent.status !== "error" &&
      agent.profile?.devices?.some((d) => d.id === udid)
    ) {
      return true;
    }
  }

  return false;
}

/** Shut down and delete one recorded simulator. */
export async function deleteRecordedSimulator(
  sim: CreatedSimulator,
): Promise<void> {
  await localDeviceSource.close(sim.udid).catch(() => undefined);
  disconnectSimulator(sim.udid);
  try {
    await localDeviceSource.delete(sim.udid);
  } catch (e) {
    // Already gone is what we wanted.
    if (!/Invalid device|not found/i.test(String(e))) {
      throw e;
    }
  }
  forgetCreatedSimulator(sim.udid);
}

/** The simulators a session's agents made, once it no longer has a folder for them. */
export async function deleteSessionSimulators(
  sessionId: string,
  trigger: "deleted" | "paused",
): Promise<number> {
  if (process.platform !== "darwin") {
    return 0;
  }
  let deleted = 0;
  for (const sim of sessionSimulators(sessionId)) {
    if (heldElsewhere(sim.udid, sessionId)) {
      continue;
    }
    try {
      await deleteRecordedSimulator(sim);
      deleted += 1;
      info(`[simulators] deleted ${sim.name} with its session`);
    } catch (e) {
      warn(`[simulators] couldn't delete ${sim.name}: ${String(e)}`);
    }
  }
  if (deleted > 0) {
    capture("session_simulators_deleted", {
      trigger,
      count_bucket: bucketCount(deleted),
    });
  }

  return deleted;
}

export { heldElsewhere as simulatorHeldOutside };
