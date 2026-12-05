import {
  execFile,
  spawn,
  type ChildProcess,
  type ChildProcessByStdio,
  type ChildProcessWithoutNullStreams,
  type ExecFileOptions,
  type PromiseWithChild,
  type SpawnOptions,
  type SpawnOptionsWithStdioTuple,
  type StdioNull,
  type StdioPipe,
} from "node:child_process";
import path from "node:path";
import type { Readable } from "node:stream";
import { promisify } from "node:util";
import { resolveExecutableSync } from "./resolveExecutable";

export interface CliInvocation {
  command: string;
  args: string[];
  /** Spread into the spawn options: the cmd.exe line is quoted by hand. */
  options: { windowsVerbatimArguments?: boolean; windowsHide?: boolean };
}

const CMD_META = /([()\][%!^"`<>&|;, *?])/g;
const resolved = new Map<string, string | null>();

/** One argument for `cmd.exe /s /c`, meta characters escaped twice since a `.cmd` shim reparses them. */
export function quoteCmdArg(arg: string): string {
  const quoted = `"${arg
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/(\\*)$/, "$1$1")}"`;

  return quoted.replace(CMD_META, "^$1").replace(CMD_META, "^$1");
}

function windowsTarget(command: string): string {
  if (path.win32.extname(command) || /[\\/]/.test(command)) {
    return command;
  }
  if (!resolved.has(command)) {
    resolved.set(command, resolveExecutableSync(command, "win32"));
  }

  return resolved.get(command) ?? command;
}

/**
 * How to spawn a CLI without a shell. Windows can't `spawn` a `.cmd`/`.bat`
 * (npm's shims for `claude`, `codex`, `npx`), so those run through
 * `cmd.exe /d /s /c`. Elsewhere the command passes through untouched.
 */
export function cliInvocation(
  command: string,
  args: readonly string[],
  platform: NodeJS.Platform = process.platform,
): CliInvocation {
  if (platform !== "win32") {
    return { command, args: [...args], options: {} };
  }
  const target = windowsTarget(command);
  if (!/\.(cmd|bat)$/i.test(target)) {
    return { command: target, args: [...args], options: { windowsHide: true } };
  }
  const line = [target.replace(CMD_META, "^$1"), ...args.map(quoteCmdArg)].join(
    " ",
  );

  return {
    command: process.env.ComSpec ?? process.env.COMSPEC ?? "cmd.exe",
    args: ["/d", "/s", "/c", `"${line}"`],
    options: { windowsVerbatimArguments: true, windowsHide: true },
  };
}

/** Forget cached `where` lookups, for tests and after installs. */
export function resetCliResolution(): void {
  resolved.clear();
}

/** `spawn` for a CLI that may be a `.cmd` shim on Windows. */
export function spawnCli(
  command: string,
  args: readonly string[],
  options: SpawnOptionsWithStdioTuple<StdioNull, StdioPipe, StdioPipe>,
): ChildProcessByStdio<null, Readable, Readable>;
export function spawnCli(
  command: string,
  args: readonly string[],
  options: SpawnOptionsWithStdioTuple<StdioPipe, StdioPipe, StdioPipe>,
): ChildProcessWithoutNullStreams;
export function spawnCli(
  command: string,
  args: readonly string[],
  options?: SpawnOptions,
): ChildProcess;
export function spawnCli(
  command: string,
  args: readonly string[],
  options: SpawnOptions = {},
): ChildProcess {
  const inv = cliInvocation(command, args);

  return spawn(inv.command, inv.args, { ...options, ...inv.options });
}

/** Promisified `execFile` for a CLI that may be a `.cmd` shim on Windows. */
export function execFileCli(
  command: string,
  args: readonly string[],
  options: ExecFileOptions = {},
): PromiseWithChild<{ stdout: string; stderr: string }> {
  const inv = cliInvocation(command, args);

  return promisify(execFile)(inv.command, inv.args, {
    ...options,
    ...inv.options,
    encoding: "utf8",
  });
}
