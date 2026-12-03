/**
 * The MCP endpoint agents are given: a stable port that forwards to whichever
 * host is up. A connection made while no host is (a restart, an update) waits
 * for the next one, and gets a 503 if none comes in time.
 */

import crypto from "node:crypto";
import net from "node:net";

const WAIT_FOR_HOST_MS = 60_000;

const UNAVAILABLE_BODY = JSON.stringify({
  jsonrpc: "2.0",
  id: null,
  error: { code: -32000, message: "Argus is restarting; try again shortly" },
});
const UNAVAILABLE = [
  "HTTP/1.1 503 Service Unavailable",
  "Content-Type: application/json",
  "Retry-After: 5",
  "Connection: close",
  `Content-Length: ${Buffer.byteLength(UNAVAILABLE_BODY)}`,
  "",
  UNAVAILABLE_BODY,
].join("\r\n");

export class McpProxy {
  readonly token = crypto.randomBytes(32).toString("hex");
  private server: net.Server | null = null;
  private upstream: number | null = null;
  private readonly waiting = new Set<{
    socket: net.Socket;
    timer: NodeJS.Timeout;
  }>();

  constructor(private readonly waitMs = WAIT_FOR_HOST_MS) {}

  async listen(): Promise<number> {
    const server = net.createServer((socket) => this.accept(socket));
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });

    return (server.address() as net.AddressInfo).port;
  }

  setUpstream(port: number | null): void {
    this.upstream = port;
    if (port === null) {
      return;
    }
    for (const entry of [...this.waiting]) {
      this.waiting.delete(entry);
      clearTimeout(entry.timer);
      this.forward(entry.socket, port);
    }
  }

  close(): void {
    this.server?.close();
    for (const entry of this.waiting) {
      clearTimeout(entry.timer);
      entry.socket.destroy();
    }
    this.waiting.clear();
  }

  private accept(socket: net.Socket): void {
    socket.on("error", () => undefined);
    if (this.upstream !== null) {
      this.forward(socket, this.upstream);

      return;
    }
    this.hold(socket);
  }

  private hold(socket: net.Socket): void {
    socket.pause();
    const entry = {
      socket,
      timer: setTimeout(() => {
        this.waiting.delete(entry);
        socket.end(UNAVAILABLE);
      }, this.waitMs),
    };
    socket.once("close", () => {
      clearTimeout(entry.timer);
      this.waiting.delete(entry);
    });
    this.waiting.add(entry);
  }

  private forward(socket: net.Socket, port: number): void {
    const upstream = net.connect(port, "127.0.0.1");
    let connected = false;
    upstream.once("connect", () => {
      connected = true;
      socket.pipe(upstream);
      upstream.pipe(socket);
      socket.resume();
    });
    upstream.on("error", () => {
      if (connected) {
        socket.destroy();

        return;
      }
      // The host went away without saying so: wait for the next one.
      if (this.upstream === port) {
        this.upstream = null;
      }
      this.hold(socket);
    });
    socket.once("close", () => upstream.destroy());
  }
}
