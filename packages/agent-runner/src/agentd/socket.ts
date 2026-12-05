import {
  isIpcListening,
  isNamedPipe,
  removeStaleSocket,
} from "@argus/host-kit";
import fs from "node:fs";
import net from "node:net";

/**
 * Listen on an owner-only Unix socket (or named pipe). A stale socket file is
 * cleared; one something still answers on means another daemon has this home.
 */
export async function listenOwnerOnly(
  socketPath: string,
  accept: (socket: net.Socket) => void,
): Promise<net.Server> {
  if (await isIpcListening(socketPath)) {
    throw new Error(`another agent daemon is running on ${socketPath}`);
  }
  removeStaleSocket(socketPath);
  const server = net.createServer(accept);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => resolve());
  });
  if (!isNamedPipe(socketPath)) {
    fs.chmodSync(socketPath, 0o600);
  }

  return server;
}
