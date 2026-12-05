/**
 * The machine a device runs on. Simulator code asks the machine to run
 * `simctl`, spawn the bridge, reach a stream port or find a bundled tool, and
 * stays the same whether that machine is this Mac or one behind SSH.
 */

import {
  type ChildProcessWithoutNullStreams,
  execFile,
  spawn,
} from "node:child_process";
import * as net from "node:net";
import type { Duplex } from "node:stream";
import { promisify } from "node:util";
import { deviceAssetPath } from "./assets";

const execFileAsync = promisify(execFile);

export type DeviceTool =
  | "argus-sim-bridge"
  | "argus-sim-input"
  | "scrcpy-server.jar";

export interface ExecOptions {
  timeoutMs?: number;
}

export interface DeviceMachine {
  /** Null for this Mac. */
  readonly hostId: string | null;
  /** Run to completion; rejects with an Error carrying stderr, like execFile. */
  exec: (
    file: string,
    args: string[],
    opts?: ExecOptions,
  ) => Promise<{ stderr: string; stdout: string }>;
  /** A long-lived process with piped stdio. */
  spawn: (file: string, args: string[]) => ChildProcessWithoutNullStreams;
  /** A byte stream to a loopback TCP port on that machine. */
  connect: (port: number) => Duplex;
  /** Absolute path of a bundled tool there, installing it first if needed. */
  toolPath: (tool: DeviceTool) => Promise<string>;
}

export const localMachine: DeviceMachine = {
  hostId: null,
  async exec(file, args, opts) {
    return execFileAsync(file, args, { timeout: opts?.timeoutMs ?? 0 });
  },
  spawn(file, args) {
    return spawn(file, args, { stdio: ["pipe", "pipe", "pipe"] });
  },
  connect(port) {
    return net.connect(port, "127.0.0.1");
  },
  toolPath(tool) {
    return Promise.resolve(deviceAssetPath(tool));
  },
};
