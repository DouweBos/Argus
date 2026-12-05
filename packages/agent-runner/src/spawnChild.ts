/**
 * Every runner starts its agent's process here: through the agent daemon, so
 * it outlives the host, or as a plain child when there's no daemon.
 */

import type { StreamProtocol } from "./agentd/protocol";
import type { RunnerChild } from "./child";
import { cliInvocation } from "@argus/host-kit";
import { spawn } from "node:child_process";
import { spawnDurable } from "./agentd/connection";

export interface RunnerSpawnOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Set for an agent's own process; one-shots and probes stay plain children. */
  durable?: { agentId: string; protocol: StreamProtocol };
}

export async function spawnRunnerChild(
  command: string,
  args: string[],
  opts: RunnerSpawnOptions,
): Promise<RunnerChild> {
  if (opts.durable) {
    const child = await spawnDurable({
      agentId: opts.durable.agentId,
      command,
      args,
      cwd: opts.cwd,
      env: opts.env,
      protocol: opts.durable.protocol,
    });
    if (child) {
      return child;
    }
  }

  const cli = cliInvocation(command, args);

  return spawn(cli.command, cli.args, {
    cwd: opts.cwd,
    stdio: ["pipe", "pipe", "pipe"],
    env: opts.env,
    ...cli.options,
  });
}
