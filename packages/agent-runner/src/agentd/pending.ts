/**
 * Requests a runner sent that nobody has answered yet: a permission prompt
 * that went out while no host was connected must still reach the next one.
 * Only the request's id is read; the host keeps all the protocol knowledge.
 */

import type { StreamProtocol } from "./protocol";

interface Parsed {
  type?: string;
  request_id?: unknown;
  response?: { request_id?: unknown };
  id?: unknown;
  method?: unknown;
  result?: unknown;
  error?: unknown;
}

function parse(line: string): Parsed | null {
  try {
    const value = JSON.parse(line) as unknown;

    return value && typeof value === "object" ? (value as Parsed) : null;
  } catch {
    return null;
  }
}

function key(id: unknown): string | null {
  return typeof id === "string" || typeof id === "number" ? String(id) : null;
}

export class PendingRequests {
  /** Request id → offset of the line that asked. */
  private readonly open = new Map<string, number>();

  constructor(private readonly protocol: StreamProtocol) {}

  /** A line the runner wrote. */
  fromChild(line: string, offset: number): void {
    if (this.protocol === "stream-json") {
      if (!line.includes("control_")) {
        return;
      }
      const msg = parse(line);
      const id = key(msg?.request_id);
      if (!id) {
        return;
      }
      if (msg?.type === "control_request") {
        this.open.set(id, offset);
      } else if (msg?.type === "control_cancel_request") {
        this.open.delete(id);
      }
    } else if (this.protocol === "jsonrpc") {
      if (!line.includes('"method"') || !line.includes('"id"')) {
        return;
      }
      const msg = parse(line);
      const id = key(msg?.id);
      if (id && typeof msg?.method === "string") {
        this.open.set(id, offset);
      }
    }
  }

  /** A line the host wrote to the runner. */
  toChild(line: string): void {
    if (this.protocol === "stream-json") {
      if (!line.includes("control_response")) {
        return;
      }
      const msg = parse(line);
      const id = key(msg?.response?.request_id);
      if (msg?.type === "control_response" && id) {
        this.open.delete(id);
      }
    } else if (this.protocol === "jsonrpc") {
      if (!line.includes('"id"')) {
        return;
      }
      const msg = parse(line);
      const id = key(msg?.id);
      if (
        id &&
        msg?.method === undefined &&
        (msg?.result !== undefined || msg?.error !== undefined)
      ) {
        this.open.delete(id);
      }
    }
  }

  /** Offsets of every unanswered request, oldest first. */
  offsets(): number[] {
    return [...this.open.values()].sort((a, b) => a - b);
  }
}
