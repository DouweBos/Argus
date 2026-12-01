/** Each agent's record on disk, so a daemon that died leaves word of what it had. */

import type { AgentRecord } from "./protocol";
import fs from "node:fs";
import { agentRecordPath, agentsDir, agentStdoutPath } from "./paths";

/** What a previous daemon left: anything not marked exited lost its pipes with it. */
export function loadLeftRecords(home: string): AgentRecord[] {
  let ids: string[];
  try {
    ids = fs.readdirSync(agentsDir(home));
  } catch {
    return [];
  }
  const records: AgentRecord[] = [];
  for (const id of ids) {
    let record: AgentRecord;
    try {
      record = JSON.parse(
        fs.readFileSync(agentRecordPath(home, id), "utf8"),
      ) as AgentRecord;
    } catch {
      continue;
    }
    if (record.agentId !== id) {
      continue;
    }
    if (!record.exit) {
      record.exit = { code: null, signal: "lost", at: Date.now() };
      persistRecord(home, record);
    }
    record.logSize = fileSize(agentStdoutPath(home, id));
    records.push(record);
  }

  return records;
}

export function persistRecord(home: string, record: AgentRecord): void {
  fs.writeFileSync(
    agentRecordPath(home, record.agentId),
    JSON.stringify(record),
    {
      mode: 0o600,
    },
  );
}

function fileSize(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}
