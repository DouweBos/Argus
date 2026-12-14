import { killTree, spawnCli } from "@argus/host-kit";
import {
  ReadBuffer,
  serializeMessage,
} from "@modelcontextprotocol/sdk/shared/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import type { ChildProcessWithoutNullStreams } from "node:child_process";

export interface StdioServer {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
}

/**
 * A stdio MCP transport spawned through `spawnCli`, so `.cmd` shims resolve on
 * Windows, and closed with `killTree`, so `npx`-style launchers take their child along.
 */
export class CliStdioTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;

  private child: ChildProcessWithoutNullStreams | null = null;
  private readonly buffer = new ReadBuffer();

  constructor(private readonly server: StdioServer) {}

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawnCli(this.server.command, this.server.args, {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ...this.server.env },
        cwd: this.server.cwd,
        detached: process.platform !== "win32",
        windowsHide: true,
      });
      this.child = child;
      child.once("error", (err) => {
        reject(err);
        this.onerror?.(err);
      });
      child.once("spawn", () => resolve());
      child.once("close", () => {
        this.child = null;
        this.onclose?.();
      });
      child.stderr.resume();
      child.stdout.on("data", (chunk: Buffer) => {
        this.buffer.append(chunk);
        for (;;) {
          try {
            const msg = this.buffer.readMessage();
            if (!msg) {
              break;
            }
            this.onmessage?.(msg);
          } catch (err) {
            this.onerror?.(err as Error);
          }
        }
      });
    });
  }

  send(message: JSONRPCMessage): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.child) {
        reject(new Error("not connected"));

        return;
      }
      this.child.stdin.write(serializeMessage(message), (err) =>
        err ? reject(err) : resolve(),
      );
    });
  }

  close(): Promise<void> {
    const child = this.child;
    this.child = null;
    this.buffer.clear();
    if (child?.pid) {
      try {
        killTree(child.pid, "SIGTERM");
      } catch {
        // Already gone.
      }
    }

    return Promise.resolve();
  }
}
