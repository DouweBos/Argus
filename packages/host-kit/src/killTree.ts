import { spawn } from "node:child_process";

/**
 * Signal a process and everything it started. POSIX signals the process group
 * (spawn it `detached`), throwing like `process.kill` when it's gone; Windows
 * has neither groups nor signals, so `taskkill /T /F` ends the tree.
 */
export function killTree(
  pid: number,
  signal: NodeJS.Signals | number,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform === "win32") {
    const proc = spawn("taskkill", ["/T", "/F", "/PID", String(pid)], {
      stdio: "ignore",
      windowsHide: true,
    });
    proc.on("error", () => {
      // No taskkill: nothing better to try.
    });
    proc.unref();

    return;
  }
  process.kill(-pid, signal);
}
