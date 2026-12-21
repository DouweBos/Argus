/**
 * One authenticated client channel: decrypts frames, parses envelopes, answers
 * requests through `route`, and sends responses, events, media and tunnel bytes
 * back on the same encrypted channel. What a request does and which events a
 * client hears is the embedder's; Argus's `DeviceConnection` extends this.
 */

import type { NoiseSession } from "./noise";
import {
  Envelope,
  EventPayloads,
  type RemoteEventType,
} from "@argus/remote-protocol";
import { closeConnection } from "./connectionScope";
import { releaseConnection } from "./deviceClaims";
import { GatewayError, unknownMethodError } from "./errors";
import { TAG_JSON, TAG_MEDIA } from "./media";
import { PortTunnelHub } from "./tunnel/hub";
import { TAG_TUNNEL } from "./tunnel/protocol";

export type FrameCipher = Pick<NoiseSession, "decrypt" | "encrypt">;

/** The local UI socket's cipher: owning the socket file is the authentication. */
export const PASS_THROUGH: FrameCipher = {
  encrypt: (plain) => plain,
  decrypt: (cipher) => cipher,
};

export interface GatewayConnectionOptions {
  /** Whether a tunnel's session still exists; tunnels to a deleted one close. */
  sessionExists?: (sessionId: string) => boolean;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export abstract class GatewayConnection {
  /** Identifies this connection for claims; a reconnect is a new holder. */
  readonly connectionId = crypto.randomUUID();
  private sendSeq = 0;
  private recvSeq = -1;
  private proven = false;
  /** Agent ids (and other stream keys) this client follows. */
  protected readonly subscriptions = new Set<string>();
  private closer: (() => void) | null = null;
  protected bufferedProbe: (() => number) | null = null;
  /** Forwarded TCP connections to this host's ports, as `tunnelAllowed` permits. */
  protected readonly tunnels: PortTunnelHub;

  constructor(
    private readonly session: FrameCipher,
    private readonly sink: (bytes: Uint8Array) => void,
    options: GatewayConnectionOptions = {},
  ) {
    this.tunnels = new PortTunnelHub(
      {
        send: (body) => this.emitTagged(TAG_TUNNEL, body),
        buffered: () => this.bufferedProbe?.() ?? 0,
      },
      { sessionExists: options.sessionExists ?? (() => true) },
    );
  }

  /** What a request does: the embedder's methods. */
  protected abstract route(method: string, params: unknown): Promise<unknown>;

  /** Whether this client may open (or close) a tunnel to `port`. */
  protected tunnelAllowed(_method: string, _port: unknown): boolean {
    return false;
  }

  /** A frame tagged other than JSON, media or tunnel; true when handled. */
  protected onTaggedFrame(_tag: number, _body: Uint8Array): boolean {
    return false;
  }

  protected subscribe(id: string): void {
    this.subscriptions.add(id);
  }

  protected unsubscribe(id: string): void {
    this.subscriptions.delete(id);
  }

  /**
   * Whether a frame from the peer has decrypted yet. A replayed handshake
   * message gets a reply, but only the real key holder can send this.
   */
  peerProven(): boolean {
    return this.proven;
  }

  /** Register how to tear down the underlying socket (set by the server). */
  setCloser(fn: () => void): void {
    this.closer = fn;
  }

  /** Probe the socket's outbound buffer, for backpressure-based frame dropping. */
  setBufferedProbe(fn: () => number): void {
    this.bufferedProbe = fn;
  }

  close(): void {
    this.closer?.();
  }

  /** Release what the connection held: its tunnels, device claims and scoped work. */
  dispose(): void {
    this.tunnels.dispose();
    releaseConnection(this.connectionId);
    closeConnection(this.connectionId);
  }

  /** Handle one encrypted inbound frame from the transport. */
  async onFrame(cipher: Uint8Array): Promise<void> {
    let envelope: Envelope;
    try {
      const plain = this.session.decrypt(cipher);
      this.proven = true;
      // Handled synchronously, before any await, so the socket's frame order is
      // the order the receiver sees.
      if (plain.length > 0 && this.onTaggedFrame(plain[0], plain.subarray(1))) {
        return;
      }
      // Only tunnels `tunnel.open` let through exist; bytes for any other id are dropped.
      if (plain.length > 0 && plain[0] === TAG_TUNNEL) {
        this.tunnels.onBody(plain.subarray(1));

        return;
      }
      // Inbound media (tag 0x01) is client→gateway only in theory; the client
      // never sends it, so drop anything that isn't a JSON envelope.
      if (plain.length === 0 || plain[0] !== TAG_JSON) {
        return;
      }
      envelope = Envelope.parse(JSON.parse(decoder.decode(plain.subarray(1))));
    } catch {
      // Undecryptable or malformed frames are dropped silently — a
      // well-behaved peer never produces them, an attacker learns nothing.
      return;
    }

    // Reject stale/replayed app-layer frames (Noise already blocks replays
    // within a session; this guards reordering across the envelope layer).
    if (envelope.seq <= this.recvSeq) {
      return;
    }
    this.recvSeq = envelope.seq;

    if (envelope.type === "sub") {
      if (envelope.action === "subscribe") {
        this.subscribe(envelope.agent_id);
      } else {
        this.unsubscribe(envelope.agent_id);
      }

      return;
    }

    if (envelope.type === "req") {
      await this.handleRequest(envelope.id, envelope.method, envelope.params);
    }
    // "res"/"evt" are gateway→device only; ignore if a client sends them.
  }

  private async handleRequest(
    id: string,
    method: string,
    params: unknown,
  ): Promise<void> {
    try {
      const ok = await this.route(method, params);
      this.emit({ type: "res", seq: this.nextSeq(), id, ok });
    } catch (err) {
      const code =
        err instanceof GatewayError ? err.code : ("internal" as const);
      const message = err instanceof Error ? err.message : "error";
      const data = err instanceof GatewayError ? err.data : undefined;
      this.emit({
        type: "res",
        seq: this.nextSeq(),
        id,
        error: { code, message, data },
      });
    }
  }

  /**
   * The `tunnel.*` control plane: forward a client's loopback connection to a
   * port on this host, when `tunnelAllowed` says so.
   */
  protected async handleTunnel(
    method: string,
    params: unknown,
  ): Promise<unknown> {
    const p = (params ?? {}) as Record<string, unknown>;
    if (!this.tunnelAllowed(method, p.port)) {
      throw new GatewayError(
        "capability_denied",
        "device lacks 'admin' capability",
      );
    }
    switch (method) {
      case "tunnel.open":
        return await this.tunnels.open({
          tunnel_id: Number(p.tunnel_id),
          session_id: String(p.session_id ?? ""),
          port: Number(p.port),
        });
      case "tunnel.close":
        this.tunnels.close(Number(p.tunnel_id));

        return {};
      default:
        throw unknownMethodError("capability_denied", method);
    }
  }

  /** Send a typed event, validated against the shared schema first. */
  protected pushEvent(
    event: RemoteEventType,
    agentId: string | null,
    payload: unknown,
  ): void {
    // A bug that leaks an unexpected field is caught here rather than shipped.
    const parsed = EventPayloads[event].safeParse(payload);
    if (!parsed.success) {
      return;
    }
    this.emit({
      type: "evt",
      seq: this.nextSeq(),
      event,
      agent_id: agentId,
      payload: parsed.data,
    });
  }

  private nextSeq(): number {
    return this.sendSeq++;
  }

  private emit(envelope: Envelope): void {
    this.emitTagged(TAG_JSON, encoder.encode(JSON.stringify(envelope)));
  }

  /** Send a binary media message (config/frame) on the same encrypted channel. */
  protected emitMedia(body: Uint8Array): void {
    this.emitTagged(TAG_MEDIA, body);
  }

  protected emitTagged(tag: number, body: Uint8Array): void {
    const plain = new Uint8Array(1 + body.length);
    plain[0] = tag;
    plain.set(body, 1);
    this.sink(this.session.encrypt(plain));
  }
}
