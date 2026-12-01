import fs from "node:fs";
import net from "node:net";

/**
 * Listen on an owner-only Unix socket. A stale socket file is cleared; one
 * something still answers on means another daemon has this home.
 */
export async function listenOwnerOnly(
  socketPath: string,
  accept: (socket: net.Socket) => void,
): Promise<net.Server> {
  if (fs.existsSync(socketPath)) {
    if (await isListening(socketPath)) {
      throw new Error(`another agent daemon is running on ${socketPath}`);
    }
    fs.unlinkSync(socketPath);
  }
  const server = net.createServer(accept);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => resolve());
  });
  fs.chmodSync(socketPath, 0o600);

  return server;
}

function isListening(socketPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(socketPath);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}
