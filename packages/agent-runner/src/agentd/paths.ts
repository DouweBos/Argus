import { ipcPath } from "@argus/host-kit";
import path from "node:path";

export function agentdSocketPath(home: string): string {
  return ipcPath(home, "agentd");
}

export function agentdLogPath(home: string): string {
  return path.join(home, "logs", "agentd.log");
}

export function agentsDir(home: string): string {
  return path.join(home, "agents");
}

/** Ids name directories we later delete, so only UUID-like ones pass. */
export function agentDir(home: string, agentId: string): string {
  if (!/^[\w-]+$/.test(agentId)) {
    throw new Error(`bad agent id: ${agentId}`);
  }

  return path.join(agentsDir(home), agentId);
}

export function agentRecordPath(home: string, agentId: string): string {
  return path.join(agentDir(home, agentId), "record.json");
}

export function agentStdoutPath(home: string, agentId: string): string {
  return path.join(agentDir(home, agentId), "stdout.log");
}
