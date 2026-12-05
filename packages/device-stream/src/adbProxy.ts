/**
 * A loopback adb server that is really a device host's, reached over the
 * machine's streams. Tools that only speak to "the adb server" (conductor,
 * through `ADB_SERVER_SOCKET`) then drive a remote device unchanged:
 *
 * - serials are qualified (`<hostId>~emulator-5554`) on the way out and
 *   unqualified on the way in, so they can't collide with this Mac's;
 * - `adb forward tcp:N` also listens on this Mac's port N, since the client
 *   connects to the forward where it runs, and the remote adb server listens
 *   where it runs;
 * - `host:version` is answered here, so a version mismatch never makes the
 *   client kill the remote server, and `host:kill` never reaches it.
 */

import { log } from "@argus/host-kit";
import * as net from "node:net";
import type { Duplex } from "node:stream";

const ADB_SERVER_PORT = 5037;

/** adb's wire protocol version since 2017 (1.0.41). */
export const ADB_SERVER_VERSION = 41;

export interface AdbProxyOptions {
  hostId: string;
  /** Stream to a loopback port on the device host. */
  connect: (port: number) => Duplex;
  /** The id a host serial goes by here. */
  qualify: (serial: string) => string;
  /** Prefer this port, so a conductor daemon started earlier still finds it. */
  preferredPort?: number;
  serverVersion?: number;
}

function hex4(n: number): string {
  return n.toString(16).padStart(4, "0");
}

function frame(payload: string): Buffer {
  const body = Buffer.from(payload, "utf8");

  return Buffer.concat([Buffer.from(hex4(body.length), "ascii"), body]);
}

/** Read one length-prefixed request off a buffer; null until it's all there. */
export function takeRequest(
  buf: Buffer,
): { request: string; rest: Buffer } | null {
  if (buf.length < 4) {
    return null;
  }
  const len = Number.parseInt(buf.subarray(0, 4).toString("ascii"), 16);
  if (!Number.isFinite(len) || buf.length < 4 + len) {
    return null;
  }

  return {
    request: buf.subarray(4, 4 + len).toString("utf8"),
    rest: buf.subarray(4 + len),
  };
}

/** Qualify the serial at the start of each `adb devices` line. */
export function qualifyDeviceList(
  text: string,
  qualify: (serial: string) => string,
): string {
  return text
    .split("\n")
    .map((line) => {
      const m = /^(\S+)(\s.*)$/.exec(line);

      return m ? `${qualify(m[1])}${m[2]}` : line;
    })
    .join("\n");
}

/** What a client request means to the proxy. */
export type AdbRequestKind =
  | { kind: "devices"; track: boolean }
  | { kind: "forward"; port: number }
  | { kind: "kill" }
  | { kind: "killforward"; port: number | null }
  | { kind: "pass" }
  | { kind: "version" };

export function classifyRequest(request: string): AdbRequestKind {
  if (request === "host:version") {
    return { kind: "version" };
  }
  if (request === "host:kill") {
    return { kind: "kill" };
  }
  const devices = /^host:(track-)?devices(-l)?$/.exec(request);
  if (devices) {
    return { kind: "devices", track: devices[1] !== undefined };
  }
  const forward = /:forward:(?:norebind:)?tcp:(\d+);/.exec(request);
  if (request.startsWith("host") && forward) {
    return { kind: "forward", port: Number(forward[1]) };
  }
  const kill = /:killforward(?::tcp:(\d+)|-all)$/.exec(request);
  if (request.startsWith("host") && kill) {
    return { kind: "killforward", port: kill[1] ? Number(kill[1]) : null };
  }

  return { kind: "pass" };
}

export class AdbProxy {
  private server: net.Server | null = null;
  private readonly forwards = new Map<number, net.Server>();
  private readonly sockets = new Set<Duplex>();
  private readonly prefix: string;
  port = 0;

  constructor(private readonly opts: AdbProxyOptions) {
    this.prefix = opts.qualify("");
  }

  /** Listen on loopback; resolves with the port. */
  async start(): Promise<number> {
    const listen = (port: number) =>
      new Promise<net.Server>((resolve, reject) => {
        const server = net.createServer((c) => this.accept(c));
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server));
      });
    try {
      this.server = await listen(this.opts.preferredPort ?? 0);
    } catch {
      this.server = await listen(0);
    }
    this.port = (this.server.address() as net.AddressInfo).port;

    return this.port;
  }

  stop(): void {
    this.server?.close();
    this.server = null;
    for (const f of this.forwards.values()) {
      f.close();
    }
    this.forwards.clear();
    for (const s of this.sockets) {
      s.destroy();
    }
    this.sockets.clear();
  }

  private track<T extends Duplex>(s: T): T {
    this.sockets.add(s);
    s.on("close", () => this.sockets.delete(s));
    s.on("error", () => s.destroy());

    return s;
  }

  private unqualify(request: string): string {
    return this.prefix ? request.split(this.prefix).join("") : request;
  }

  private accept(client: net.Socket): void {
    this.track(client);
    let buf: Buffer = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      const taken = takeRequest(buf);
      if (!taken) {
        return;
      }
      client.off("data", onData);
      client.pause();
      this.handle(client, taken.request, taken.rest);
    };
    client.on("data", onData);
  }

  private handle(client: net.Socket, raw: string, rest: Buffer): void {
    const request = this.unqualify(raw);
    const what = classifyRequest(request);
    if (what.kind === "version") {
      client.end(
        Buffer.concat([
          Buffer.from("OKAY"),
          frame(hex4(this.opts.serverVersion ?? ADB_SERVER_VERSION)),
        ]),
      );

      return;
    }
    if (what.kind === "kill") {
      client.end(Buffer.from("OKAY"));

      return;
    }
    if (what.kind === "forward") {
      this.listenForward(what.port);
    } else if (what.kind === "killforward") {
      this.dropForward(what.port);
    }

    const upstream = this.track(this.opts.connect(ADB_SERVER_PORT));
    upstream.write(frame(request));
    if (rest.length > 0) {
      upstream.write(rest);
    }
    if (what.kind === "devices") {
      this.relayDevices(upstream, client);
    } else {
      upstream.pipe(client);
    }
    client.pipe(upstream);
    client.resume();
    upstream.on("close", () => client.destroy());
    client.on("close", () => upstream.destroy());
  }

  /** `OKAY` then one (or, tracking, a stream of) length-prefixed lists. */
  private relayDevices(upstream: Duplex, client: net.Socket): void {
    let buf: Buffer = Buffer.alloc(0);
    let status = false;
    upstream.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      if (!status) {
        if (buf.length < 4) {
          return;
        }
        const head = buf.subarray(0, 4).toString("ascii");
        client.write(buf.subarray(0, 4));
        buf = buf.subarray(4);
        status = true;
        if (head !== "OKAY") {
          client.write(buf);
          buf = Buffer.alloc(0);

          return;
        }
      }
      for (;;) {
        const taken = takeRequest(buf);
        if (!taken) {
          break;
        }
        client.write(
          frame(qualifyDeviceList(taken.request, (s) => this.opts.qualify(s))),
        );
        buf = taken.rest;
      }
    });
    upstream.on("end", () => client.end());
  }

  /** Mirror a remote `adb forward tcp:N` on this Mac's port N. */
  private listenForward(port: number): void {
    if (port === 0 || this.forwards.has(port)) {
      return;
    }
    const server = net.createServer((local) => {
      this.track(local);
      const remote = this.track(this.opts.connect(port));
      local.pipe(remote);
      remote.pipe(local);
      local.on("close", () => remote.destroy());
      remote.on("close", () => local.destroy());
    });
    server.on("error", (e) => {
      log(
        `[AdbProxy] ${this.opts.hostId}: can't mirror forward tcp:${String(port)}: ${String(e)}`,
      );
      this.forwards.delete(port);
    });
    server.listen(port, "127.0.0.1");
    this.forwards.set(port, server);
  }

  private dropForward(port: number | null): void {
    for (const [p, server] of this.forwards) {
      if (port === null || p === port) {
        server.close();
        this.forwards.delete(p);
      }
    }
  }
}
