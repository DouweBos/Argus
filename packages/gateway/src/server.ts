/**
 * Local WebSocket + static server that a tunnel (cloudflared / tailscale) or the
 * LAN exposes. Binds 127.0.0.1 by default (tunnel-only); in LAN mode it binds
 * 0.0.0.0 so other devices on the network can reach it directly.
 *
 * Paths:
 *   /device — steady-state. A client sends Noise IK message 1; we respond, then
 *             identify it by the transmitted static key. Only a pinned device
 *             completes the handshake and gets a capability-gated connection.
 *   /pair   — enrollment. Delegated to the active PairingSession (IKpsk1).
 *   GET /huddle/host-key — the desktop's static public key, so a huddle guest
 *             with only a link can handshake. Served only while a room is open.
 *   /mcp, /oauth/*, /.well-known/oauth-* — the MCP server for outside clients,
 *             behind OAuth (see `services/mcp/outside`). Off unless enabled.
 *   GET /__argus/health — unauthenticated liveness probe, so a caller can tell
 *             a tunnel that published a URL from one that actually reaches us.
 *   GET *   — the static web client bundle (when a dir is configured). Over a
 *             tunnel or the tailnet always; to a direct local-network browser
 *             only with `lanWebClient` on, since that hop is plain http.
 *
 * Opening a LAN port does NOT bypass auth: every socket still completes a Noise
 * handshake, and only pinned devices (or a valid pairing PSK) get through.
 */

import type { NoiseSession } from "./noise";
import { warn } from "@argus/host-kit";
import {
  WEB_CLIENT_HEADERS,
  webClientCsp,
} from "@argus/remote-protocol/webCsp";
import { isDirectLanPeer, HEALTH_PATH, healthBody } from "@argus/tunnel";
import { createReadStream, existsSync, statSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { NoiseHandshake } from "./noise";

/** The host's static keypair, the responder side of every handshake. */
export interface GatewayIdentity {
  priv: Uint8Array;
  pub: Uint8Array;
}

/** What the server needs from a connection it hands frames to. */
export interface ServerConnection {
  onFrame: (cipher: Uint8Array) => Promise<void>;
  /** True once a frame from the peer decrypted: it holds the key, not a replay. */
  peerProven: () => boolean;
  setCloser: (fn: () => void) => void;
  setBufferedProbe: (fn: () => number) => void;
}

/**
 * Who may connect and what a connection is: the embedder's half of the server.
 * Argus answers with its device store, account trust and `DeviceConnection`.
 */
export interface GatewayServerHooks<D = unknown> {
  /** A known device for this key; `refused` closes the socket even if a record exists. */
  resolveDevice: (clientPub: string) => Promise<{
    device: D | null;
    refused: boolean;
  }>;
  /** An unknown key still gets a socket (a huddle guest) while this is true. */
  acceptsGuests: () => boolean;
  /** The connection for a device, or for a guest when `device` is null. */
  connect: (
    device: D | null,
    clientPub: string,
    session: NoiseSession,
    send: (bytes: Uint8Array) => void,
  ) => ServerConnection;
  /**
   * After the client's first frame decrypted, so a replayed handshake message
   * never registers. `closeUnless(ms, keep)` drops the socket after `ms` unless
   * `keep()` says otherwise (a guest that never joins a room).
   */
  connected?: (
    device: D | null,
    conn: ServerConnection,
    closeUnless: (afterMs: number, keep: () => boolean) => void,
  ) => void;
  disconnected: (conn: ServerConnection) => void;
}

let hooks: GatewayServerHooks | null = null;

export function configureGatewayServer<D>(next: GatewayServerHooks<D>): void {
  hooks = next as GatewayServerHooks;
}

function serverHooks(): GatewayServerHooks {
  if (!hooks) {
    throw new Error("the gateway server is not configured");
  }

  return hooks;
}

/** A /pair socket handler supplied by the active pairing session. */
export interface PairingSocketHandler {
  /** False when the frame was refused (wrong PSK, pairing taken), to drop the socket. */
  onData: (bytes: Uint8Array, send: (out: Uint8Array) => void) => boolean;
  onClose: () => void;
}

/**
 * Caps on the unauthenticated pre-handshake surface (LAN- and tunnel-reachable):
 * a frame ceiling well above legit envelopes+image attachments but far below the
 * ws 100 MiB default, a handshake deadline so idle sockets can't be parked, and
 * socket caps so an attacker can't exhaust handles/memory before auth. Sockets
 * not yet proven to be a paired device (pre-handshake, /pair, huddle guests)
 * share their own smaller pool, so they can never take the slots paired
 * devices hold.
 */
const MAX_PAYLOAD = 16 * 1024 * 1024;
const HANDSHAKE_TIMEOUT_MS = 10_000;
const MAX_CONNECTIONS = 64;
const MAX_UNAUTHENTICATED = 32;

/**
 * Global token bucket on handshake attempts across /device and /pair, so a
 * reconnect loop can't burn CPU on DH. Sized so every route of several devices
 * plus huddle guests dialing at once stays far below it.
 */
export interface HandshakeRate {
  burst: number;
  perSecond: number;
}

const DEFAULT_HANDSHAKE_RATE: HandshakeRate = { burst: 120, perSecond: 20 };

let handshakeRate = DEFAULT_HANDSHAKE_RATE;
let handshakeTokens = handshakeRate.burst;
let handshakeRefilledAt = Date.now();

function resetHandshakeBucket(rate: HandshakeRate): void {
  handshakeRate = rate;
  handshakeTokens = rate.burst;
  handshakeRefilledAt = Date.now();
}

function takeHandshakeToken(): boolean {
  const now = Date.now();
  handshakeTokens = Math.min(
    handshakeRate.burst,
    handshakeTokens +
      ((now - handshakeRefilledAt) / 1000) * handshakeRate.perSecond,
  );
  handshakeRefilledAt = now;
  if (handshakeTokens < 1) {
    return false;
  }
  handshakeTokens -= 1;

  return true;
}

let httpServer: Server | null = null;
let wss: WebSocketServer | null = null;
let pairingHandler: PairingSocketHandler | null = null;
let deviceSockets = 0;
let unauthenticatedSockets = 0;

/** Move a socket from the unauthenticated pool to the paired devices'; false when full. */
type Promote = () => boolean;

/** Plain-HTTP routes served beside the gateway: the outside MCP endpoint. */
export interface OutsideHttpHandler {
  matches: (pathname: string) => boolean;
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
}

const outsideHttp = new Map<string, OutsideHttpHandler>();

/**
 * Set at boot, one per name (`mcp`, `webhooks`); injected rather than imported
 * so remote never imports the services behind them.
 */
export function setOutsideHttpHandler(
  handler: OutsideHttpHandler | null,
  name = "mcp",
): void {
  if (handler) {
    outsideHttp.set(name, handler);
  } else {
    outsideHttp.delete(name);
  }
}

export function setPairingHandler(handler: PairingSocketHandler | null): void {
  pairingHandler = handler;
}

function send(ws: WebSocket, bytes: Uint8Array): void {
  ws.send(bytes);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

/** A Host header fit to name in a CSP source; anything else is left out. */
const HOST_SOURCE_RE = /^[\w.-]+(?::\d+)?$|^\[[\da-f:.]+\](?::\d+)?$/i;

/**
 * The hosted origin's policy minus what only it needs (Clerk, the account
 * service, other computers' tunnels, the https upgrade the LAN can't do). The
 * socket's own origin is named as ws/wss too, for browsers whose `'self'`
 * doesn't cover WebSockets.
 */
function networkClientHeaders(
  host: string | undefined,
  connect: string[] = [],
): Record<string, string> {
  const origin = host && HOST_SOURCE_RE.test(host) ? host : null;

  return {
    "content-security-policy": webClientCsp({
      script: [],
      img: [],
      connect: [
        ...connect,
        ...(origin ? [`ws://${origin}`, `wss://${origin}`] : []),
      ],
      frame: [],
      upgradeInsecure: false,
    }),
    ...WEB_CLIENT_HEADERS,
  };
}

/** Serve the static web client, guarding against path traversal (SPA fallback). */
function serveStatic(
  staticDir: string,
  urlPath: string,
  res: ServerResponse,
  headers: Record<string, string>,
): void {
  let clean: string;
  try {
    clean = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    res.writeHead(400).end("bad request");

    return;
  }
  const rel = clean === "/" ? "index.html" : clean.replace(/^\/+/, "");
  const resolved = path.resolve(staticDir, rel);
  const base = path.resolve(staticDir);
  // Trailing separator so a sibling dir sharing the prefix (e.g. `${base}-x`)
  // can't pass the containment check.
  const inside = resolved === base || resolved.startsWith(base + path.sep);
  let file =
    inside && existsSync(resolved)
      ? resolved
      : path.join(staticDir, "index.html"); // SPA fallback
  if (!existsSync(file) || statSync(file).isDirectory()) {
    file = path.join(staticDir, "index.html");
  }
  if (!existsSync(file)) {
    res.writeHead(404).end("web client not built");

    return;
  }
  res.writeHead(200, {
    ...headers,
    "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    // The service worker must never be served stale, or a rebuilt client keeps
    // running the old push handler.
    ...(path.basename(file) === "sw.js" ? { "cache-control": "no-cache" } : {}),
  });
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
}

/** What a direct local-network browser sees while the web client is off for it. */
const LAN_WEB_OFF_PAGE = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Argus</title>
<h1>Argus</h1>
<p>The web client isn't served on this network, because it would travel unencrypted.</p>
<p>Open it through this computer's tunnel address or at argus.houwert.dev/app,
or turn on <b>Web client on this network</b> in Argus under Settings, Remote Access.</p>
`;

function serveLanWebOff(res: ServerResponse): void {
  res
    .writeHead(403, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'",
    })
    .end(LAN_WEB_OFF_PAGE);
}

/** Path a huddle guest reads the host's static public key from. */
export const HOST_KEY_PATH = "/huddle/host-key";

/**
 * The host's static public key, so a guest with only a link can run the Noise
 * IK handshake — it has no pairing to learn the key from. Public by design
 * (pairing prints it in the QR) and served only while a room is open, so a
 * host that is not sharing publishes nothing.
 */
function serveHostKey(identity: GatewayIdentity, res: ServerResponse): void {
  if (!serverHooks().acceptsGuests()) {
    res.writeHead(404).end("no huddle");

    return;
  }
  res
    .writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    })
    .end(
      JSON.stringify({ ds_pub: Buffer.from(identity.pub).toString("base64") }),
    );
}

function handleDeviceSocket(
  ws: WebSocket,
  identity: GatewayIdentity,
  promote: Promote,
): void {
  let handshakeStarted = false;
  let connection: ServerConnection | null = null;
  /** Set once the client's first frame decrypted and `connected` ran. */
  let announce: (() => void) | null = null;
  let proven = false;

  // Drop a socket that never completes the Noise handshake — no parking pre-auth.
  const deadline = setTimeout(() => {
    if (!connection) {
      ws.close();
    }
  }, HANDSHAKE_TIMEOUT_MS);
  deadline.unref?.();
  ws.on("close", () => clearTimeout(deadline));

  ws.on("message", (raw: Buffer) => {
    const bytes = new Uint8Array(raw);
    if (connection) {
      // Decryption happens before onFrame's first await, so this is settled now.
      connection.onFrame(bytes).catch(() => {});
      if (!proven && connection.peerProven()) {
        proven = true;
        announce?.();
      }

      return;
    }
    // One handshake per socket: a client can't send again before our reply,
    // so a second pre-auth frame is junk and would race a second connection.
    if (handshakeStarted) {
      ws.close();

      return;
    }
    handshakeStarted = true;
    if (!takeHandshakeToken()) {
      ws.close();

      return;
    }
    const handshake = new NoiseHandshake({
      role: "responder",
      staticKey: { priv: identity.priv, pub: identity.pub },
    });
    try {
      handshake.readMessage(bytes);
    } catch {
      ws.close();

      return;
    }
    const clientPub = Buffer.from(handshake.remoteStaticKey()).toString(
      "base64",
    );
    const { resolveDevice, acceptsGuests, connect, connected } = serverHooks();
    resolveDevice(clientPub)
      .then(({ device, refused }) => {
        if (refused || ws.readyState !== ws.OPEN) {
          ws.close();

          return;
        }
        // An unknown key is a huddle guest — but only while a room is open, so
        // with no share running the surface is exactly what it was: pinned
        // devices only. The guest still gets nothing until it presents a valid
        // token AND the host approves it.
        if (!device && !acceptsGuests()) {
          ws.close();

          return;
        }
        send(ws, handshake.writeMessage(new Uint8Array(0)));
        const conn = connect(device, clientPub, handshake.session(), (out) =>
          send(ws, out),
        );
        conn.setCloser(() => ws.close());
        conn.setBufferedProbe(() => ws.bufferedAmount);
        connection = conn;
        // Message 1 can be replayed by anyone who captured it; only the key
        // holder can follow up. Clients send a request straight away.
        const firstFrame = setTimeout(() => {
          if (!proven) {
            ws.close();
          }
        }, HANDSHAKE_TIMEOUT_MS);
        firstFrame.unref?.();
        ws.on("close", () => clearTimeout(firstFrame));
        announce = () => {
          clearTimeout(firstFrame);
          if (device && !promote()) {
            ws.close();

            return;
          }
          connected?.(device, conn, (afterMs, keep) => {
            const timer = setTimeout(() => {
              if (!keep()) {
                ws.close();
              }
            }, afterMs);
            timer.unref?.();
            ws.on("close", () => clearTimeout(timer));
          });
        };
      })
      .catch(() => ws.close());
  });

  ws.on("close", () => {
    if (connection) {
      serverHooks().disconnected(connection);
      connection = null;
    }
  });
  ws.on("error", () => ws.close());
}

function handlePairSocket(ws: WebSocket): void {
  // A legit client sends its handshake immediately, then waits (up to the
  // pairing session's own 2-min timeout) for the user's SAS confirm. Close a
  // socket that sends nothing so silent-idle sockets can't be parked.
  let gotData = false;
  const deadline = setTimeout(() => {
    if (!gotData) {
      ws.close();
    }
  }, HANDSHAKE_TIMEOUT_MS);
  deadline.unref?.();

  // The client sends exactly one handshake and then only listens, so any
  // further frame — or a refused first one — ends the socket.
  ws.on("message", (raw: Buffer) => {
    if (gotData) {
      ws.close();

      return;
    }
    gotData = true;
    const accepted =
      takeHandshakeToken() &&
      (pairingHandler?.onData(new Uint8Array(raw), (out) => send(ws, out)) ??
        false);
    if (!accepted) {
      ws.close();
    }
  });
  ws.on("close", () => {
    clearTimeout(deadline);
    pairingHandler?.onClose();
  });
  ws.on("error", () => ws.close());
}

/**
 * The hosted web client (argus.houwert.dev/app; houwert.dev/argus/app only
 * redirects there), which dials computers over their tunnels cross-origin.
 */
const HOSTED_WEB_ORIGINS = new Set(["https://argus.houwert.dev"]);

/** Lets a host embedder (e.g. Playable) admit the web app it serves from another origin. */
export function allowHostedWebOrigin(origin: string): void {
  HOSTED_WEB_ORIGINS.add(new URL(origin).origin);
}
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostnameOf(host: string | undefined): string | null {
  if (!host) {
    return null;
  }
  try {
    return new URL(`http://${host.split(",")[0].trim()}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Cross-site WebSocket defense in depth; Noise auth is what actually keeps a
 * foreign page out. Native clients send no Origin. A browser may come from
 * this gateway's own web client (same host, possibly via a tunnel that sets
 * X-Forwarded-Host), the hosted client, or a local dev server.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  hosts: (string | undefined)[],
): boolean {
  if (origin === undefined) {
    return true;
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (HOSTED_WEB_ORIGINS.has(parsed.origin)) {
    return true;
  }
  if (LOOPBACK_HOSTS.has(parsed.hostname)) {
    return true;
  }

  return hosts.some((h) => hostnameOf(h) === parsed.hostname);
}

function headerValue(value: string[] | string | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Interface the gateway is actually bound to, or null when it is not up. */
let boundHost: string | null = null;

/**
 * True when the gateway accepts connections from off-box. Pairing must not
 * advertise a LAN address the socket is not listening on.
 */
export function isGatewayOnLan(): boolean {
  return boundHost !== null && boundHost !== "127.0.0.1";
}

export interface LocalGatewayOpts {
  /** Bind address: "127.0.0.1" (tunnel-only) or "0.0.0.0" (LAN). */
  host: string;
  /** Directory of the built web client to serve, or null to skip. */
  staticDir: string | null;
  /** Whether a direct local-network browser may load the web client. */
  lanWebClient?: () => boolean;
  /** Origins the served web client may reach besides its own (telemetry). */
  webClientConnect?: string[];
  /** Handshake attempt budget; tests shrink it. */
  handshakeRate?: HandshakeRate;
}

export function startLocalGateway(
  port: number,
  identity: GatewayIdentity,
  opts: LocalGatewayOpts = { host: "127.0.0.1", staticDir: null },
): Promise<number> {
  resetHandshakeBucket(opts.handshakeRate ?? DEFAULT_HANDSHAKE_RATE);

  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      // No synchronous throw from a request may take the host down.
      try {
        handleRequest(req, res);
      } catch (err) {
        warn(`[remote] gateway request failed: ${(err as Error).message}`);
        if (!res.headersSent) {
          res.writeHead(500);
        }
        res.end();
      }
    });
    function handleRequest(req: IncomingMessage, res: ServerResponse): void {
      const route = (req.url ?? "").split("?")[0];
      const outside = [...outsideHttp.values()].find((h) => h.matches(route));
      if (outside) {
        outside.handle(req, res).catch(() => {
          if (!res.headersSent) {
            res.writeHead(500).end();
          }
        });
      } else if (req.method === "GET" && route === HEALTH_PATH) {
        res
          .writeHead(200, {
            "content-type": "application/json",
            "cache-control": "no-store",
          })
          .end(healthBody());
      } else if (req.method === "GET" && route === HOST_KEY_PATH) {
        serveHostKey(identity, res);
      } else if (opts.staticDir && req.method === "GET") {
        if (
          isDirectLanPeer(req.socket.remoteAddress, req.socket.localAddress) &&
          !opts.lanWebClient?.()
        ) {
          serveLanWebOff(res);
        } else {
          serveStatic(
            opts.staticDir,
            req.url ?? "/",
            res,
            networkClientHeaders(req.headers.host, opts.webClientConnect),
          );
        }
      } else {
        res.writeHead(426).end("upgrade required");
      }
    }
    const sockets = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_PAYLOAD,
    });

    server.on("upgrade", (req, socket, head) => {
      const upgradePath = (req.url ?? "").split("?")[0];
      if (upgradePath !== "/device" && upgradePath !== "/pair") {
        socket.destroy();

        return;
      }
      if (
        !isAllowedOrigin(req.headers.origin, [
          req.headers.host,
          headerValue(req.headers["x-forwarded-host"]),
        ])
      ) {
        socket.destroy();

        return;
      }
      if (unauthenticatedSockets >= MAX_UNAUTHENTICATED) {
        socket.destroy();

        return;
      }
      sockets.handleUpgrade(req, socket, head, (ws) => {
        unauthenticatedSockets += 1;
        let paired = false;
        ws.once("close", () => {
          if (paired) {
            deviceSockets -= 1;
          } else {
            unauthenticatedSockets -= 1;
          }
        });
        if (upgradePath === "/device") {
          handleDeviceSocket(ws, identity, () => {
            if (deviceSockets >= MAX_CONNECTIONS) {
              return false;
            }
            paired = true;
            unauthenticatedSockets -= 1;
            deviceSockets += 1;

            return true;
          });
        } else {
          handlePairSocket(ws);
        }
      });
    });

    server.on("error", (err) => {
      warn(`[remote] local gateway server error: ${err.message}`);
      reject(err);
    });
    boundHost = opts.host;
    server.listen(port, opts.host, () => {
      httpServer = server;
      wss = sockets;
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : port);
    });
  });
}

export function stopLocalGateway(): void {
  boundHost = null;
  pairingHandler = null;
  wss?.close();
  wss = null;
  httpServer?.close();
  httpServer = null;
}
