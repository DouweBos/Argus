import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

/**
 * Where a local IPC endpoint named `name` lives for this home: a Unix socket
 * in the home, or on Windows a named pipe keyed by the home (the desktop app's
 * `HostSupervisor` computes the same name).
 */
export function ipcPath(
  home: string,
  name: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === "win32") {
    const key = createHash("sha256")
      .update(path.win32.resolve(home), "utf8")
      .digest("hex")
      .slice(0, 16);

    return `\\\\.\\pipe\\argus-${key}-${name}`;
  }

  return path.posix.join(home, `${name}.sock`);
}

/** Named pipes aren't files: nothing to unlink, chmod or stat. */
export function isNamedPipe(endpoint: string): boolean {
  return /^\\\\[.?]\\pipe\\/i.test(endpoint);
}

/** Remove a stale socket file; a no-op for named pipes, which vanish with their server. */
export function removeStaleSocket(endpoint: string): void {
  if (isNamedPipe(endpoint)) {
    return;
  }
  try {
    fs.unlinkSync(endpoint);
  } catch {
    // Nothing stale to remove.
  }
}

/** Whether something answers on `endpoint`. */
export function isIpcListening(endpoint: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(endpoint);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}
