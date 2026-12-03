/** The host's end of the agent daemon socket. */

import { EventEmitter } from "node:events";
import net from "node:net";
import {
  AGENTD_MIN_PROTOCOL,
  AGENTD_PROTOCOL,
  type AgentdRequest,
  type AttachResult,
  encodeFrame,
  type EventFrame,
  type HelloResult,
  LineSplitter,
  type AgentRecord,
  type ResponseFrame,
  type SpawnResult,
} from "./protocol";

const REQUEST_TIMEOUT_MS = 10_000;

export class AgentdClient extends EventEmitter<{
  event: [frame: EventFrame];
  close: [];
}> {
  private nextId = 1;
  private readonly waiting = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: string) => void;
      timer: NodeJS.Timeout;
    }
  >();
  private closed = false;
  hello: HelloResult | null = null;

  private constructor(private readonly socket: net.Socket) {
    super();
    const lines = new LineSplitter();
    socket.on("data", (chunk) => {
      for (const { line } of lines.push(chunk)) {
        if (line.trim()) {
          this.onFrame(line);
        }
      }
    });
    socket.on("error", () => undefined);
    socket.on("close", () => {
      this.closed = true;
      for (const [, pending] of this.waiting) {
        clearTimeout(pending.timer);
        pending.reject("The agent daemon went away");
      }
      this.waiting.clear();
      this.emit("close");
    });
  }

  static connect(socketPath: string): Promise<AgentdClient> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(socketPath);
      socket.once("connect", () => {
        socket.removeListener("error", reject);
        resolve(new AgentdClient(socket));
      });
      socket.once("error", reject);
    });
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /** Agree on a protocol; rejects with the daemon's reason when there is none. */
  async greet(client: string): Promise<HelloResult> {
    this.hello = await this.request<HelloResult>({
      op: "hello",
      min: AGENTD_MIN_PROTOCOL,
      max: AGENTD_PROTOCOL,
      client,
    });

    return this.hello;
  }

  spawn(req: Extract<AgentdRequest, { op: "spawn" }>): Promise<SpawnResult> {
    return this.request(req);
  }

  attach(agentId: string, from: number): Promise<AttachResult> {
    return this.request({ op: "attach", agentId, from });
  }

  list(): Promise<AgentRecord[]> {
    return this.request({ op: "list" });
  }

  request<T>(req: AgentdRequest): Promise<T> {
    if (this.closed) {
      return Promise.reject("The agent daemon isn't connected");
    }
    const id = this.nextId++;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(`The agent daemon didn't answer ${req.op}`);
      }, REQUEST_TIMEOUT_MS);
      this.waiting.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      this.socket.write(encodeFrame({ ...req, id }));
    });
  }

  /** Fire and forget; a failure is the daemon's to log. */
  post(req: AgentdRequest): void {
    this.request(req).catch(() => undefined);
  }

  close(): void {
    this.socket.end();
  }

  private onFrame(raw: string): void {
    let frame: EventFrame | ResponseFrame;
    try {
      frame = JSON.parse(raw) as EventFrame | ResponseFrame;
    } catch {
      return;
    }
    if ("ev" in frame) {
      this.emit("event", frame);

      return;
    }
    const pending = this.waiting.get(frame.id);
    if (!pending) {
      return;
    }
    this.waiting.delete(frame.id);
    clearTimeout(pending.timer);
    if (frame.ok) {
      pending.resolve(frame.result);
    } else {
      pending.reject(frame.error);
    }
  }
}
