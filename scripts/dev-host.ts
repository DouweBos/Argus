/**
 * `pnpm dev:host`: build the host and run it against a dev home and port,
 * which `ARGUS_HOME` / `ARGUS_REMOTE_PORT` override. A script so the defaults
 * work outside a POSIX shell.
 */
import { spawnSync } from "node:child_process";
import os from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const env = {
  ...process.env,
  ARGUS_HOME: process.env.ARGUS_HOME || join(os.homedir(), ".argus-host-dev"),
  ARGUS_REMOTE_PORT: process.env.ARGUS_REMOTE_PORT || "47618",
};

function run(args: string[]): void {
  const { status, signal } = spawnSync(process.execPath, args, {
    cwd: ROOT,
    env,
    stdio: "inherit",
  });
  if (signal) {
    process.kill(process.pid, signal);
  }
  if (status !== 0) {
    process.exit(status ?? 1);
  }
}

run(["build-host.mjs"]);
run(["--enable-source-maps", "dist-host/argus-host.js"]);
