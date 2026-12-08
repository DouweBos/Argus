/**
 * Simulators Argus created: the pool's, and those a session's agents made, so
 * cleanup only ever deletes Argus's own: `$ARGUS_HOME/simulators.json`.
 */

import path from "node:path";
import { argusHomeDir } from "../../lib/argusHome";
import { readEnvelope, writeJson } from "../automation/jsonFile";

const SCHEMA_VERSION = 1;

export interface CreatedSimulator {
  udid: string;
  name: string;
  repo_root: string;
  created_at: number;
  /** An agent of this session made it; it goes with the session's folder. Absent on the pool's. */
  session_id?: string;
}

function filePath(): string {
  return path.join(argusHomeDir(), "simulators.json");
}

export function loadCreatedSimulators(): CreatedSimulator[] {
  return readEnvelope<CreatedSimulator>(
    filePath(),
    "created simulators",
    "simulators",
    SCHEMA_VERSION,
  );
}

function save(simulators: CreatedSimulator[]): void {
  writeJson(filePath(), { version: SCHEMA_VERSION, simulators });
}

export function recordCreatedSimulator(sim: CreatedSimulator): void {
  save([...loadCreatedSimulators().filter((s) => s.udid !== sim.udid), sim]);
}

export function forgetCreatedSimulator(udid: string): void {
  save(loadCreatedSimulators().filter((s) => s.udid !== udid));
}

export function sessionSimulators(sessionId: string): CreatedSimulator[] {
  return loadCreatedSimulators().filter((s) => s.session_id === sessionId);
}
