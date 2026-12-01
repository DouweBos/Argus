/**
 * The part of a `ChildProcess` a runner handle uses. A real child satisfies
 * it, and so does a runner the agent daemon owns (`agentd/child.ts`).
 */

import type { EventEmitter } from "node:events";
import type { Readable, Writable } from "node:stream";

export interface RunnerChild extends EventEmitter {
  readonly pid?: number;
  readonly stdin: Writable | null;
  readonly stdout: Readable | null;
  readonly stderr: Readable | null;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  readonly killed: boolean;
  kill: (signal?: NodeJS.Signals | number) => boolean;
}
