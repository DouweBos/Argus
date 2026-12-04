/**
 * Text through conductor's device-input socket, which types through XCTest
 * and so takes any Unicode. Used for what HID keys can't type: `simctl pbcopy`
 * is a silent no-op on simulators whose pasteboard Xcode's Device Hub syncs.
 */

import WebSocket from "ws";
import { getDeviceInputEndpoint } from "./deviceInput";

interface Pending {
  resolve: () => void;
  reject: (reason: unknown) => void;
}

interface Connection {
  ws: WebSocket;
  ready: Promise<void>;
  pending: Map<number, Pending>;
  seq: number;
}

const connections = new Map<string, Promise<Connection | null>>();

function open(url: string): Connection {
  const ws = new WebSocket(url);
  const connection: Connection = {
    ws,
    pending: new Map(),
    seq: 0,
    ready: new Promise((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    }),
  };
  ws.on("message", (data: WebSocket.RawData) => {
    let frame: { t?: string; seq?: number; msg?: string };
    try {
      frame = JSON.parse(String(data)) as typeof frame;
    } catch {
      return;
    }
    if (typeof frame.seq !== "number") {
      return;
    }
    const entry = connection.pending.get(frame.seq);
    connection.pending.delete(frame.seq);
    if (frame.t === "ok") {
      entry?.resolve();
    } else if (frame.t === "error") {
      entry?.reject(`Typing failed: ${frame.msg ?? "unknown error"}`);
    }
  });
  ws.on("close", () => {
    for (const entry of connection.pending.values()) {
      entry.reject("Typing failed: the input socket closed");
    }
    connection.pending.clear();
  });
  ws.on("error", () => {});

  return connection;
}

async function connect(deviceKey: string): Promise<Connection | null> {
  const endpoint = await getDeviceInputEndpoint(deviceKey);
  if (!endpoint) {
    return null;
  }
  const connection = open(endpoint.url);
  await connection.ready;

  return connection;
}

function connectionFor(deviceKey: string): Promise<Connection | null> {
  let connection = connections.get(deviceKey);
  if (!connection) {
    connection = connect(deviceKey).catch(() => null);
    connections.set(deviceKey, connection);
  }

  return connection;
}

/** Type through conductor; false when it can't reach the device. */
export async function conductorText(
  deviceKey: string,
  text: string,
): Promise<boolean> {
  let connection = await connectionFor(deviceKey);
  if (connection && connection.ws.readyState !== WebSocket.OPEN) {
    connections.delete(deviceKey);
    connection = await connectionFor(deviceKey);
  }
  if (!connection) {
    connections.delete(deviceKey);

    return false;
  }
  const seq = ++connection.seq;
  const live = connection;
  await new Promise<void>((resolve, reject) => {
    live.pending.set(seq, { resolve, reject });
    live.ws.send(JSON.stringify({ t: "text", value: text, seq, ack: true }));
  });

  return true;
}

export function closeConductorText(deviceKey: string): void {
  const connection = connections.get(deviceKey);
  connections.delete(deviceKey);
  connection?.then((c) => c?.ws.close()).catch(() => {});
}
