/**
 * The remote gateway: turns a decrypted, authenticated device channel into
 * capability-gated calls against the existing service layer, and forwards a
 * filtered, encrypted event stream back.
 *
 * Transport-agnostic on purpose — a `DeviceConnection` takes a `NoiseSession`
 * and a raw `send(bytes)` sink, so the same class is driven by the real relay
 * socket in production and by an in-memory pipe in tests.
 */

import type { PairedDevice } from "./deviceStore";
import type { NoiseSession } from "./noise";
import type { PermissionRequestPayload } from "../llm/runners/claudeCode/controlHandler";
import type { RemoteNotificationPayload } from "../notifications/broadcast";
import type { SimulatorDeviceState } from "../simulator/deviceState";
import type { H264Config } from "../simulator/h264-parser";
import type {
  AgentDraftEvent,
  AgentTranscriptDelta,
  PlatformRequest,
  RemoteAgentStatus,
} from "@argus/remote-protocol";
import {
  CONNECTION_TYPED_EVENTS,
  ConnectionTypedEventsParams,
  Envelope,
  EventPayloads,
  HuddleJoinParams,
  HuddleSayParams,
  HuddleTypingParams,
  isAgentInScope,
  isBrowserInScope,
  isDeviceInScope,
  isHuddleMethod,
  type Capability,
  type GrantScope,
  type HuddleChatPayload,
  type HuddleStatePayload,
  type RemoteEndpoint,
  type RemoteEventType,
  type RemotePlatform,
} from "@argus/remote-protocol";
import { addHostEventSink } from "@argus/host/bus";
import { log } from "@argus/host/logger";
import { appState } from "../../state";
import { currentDraft } from "../agent/conversation/drafts";
import { liveMeta } from "../agent/conversation/live";
import { onBrowserFrame } from "../browser/frameForward";
import { wantsNotification } from "../notifications/categories";
import {
  forceStopAndroidCapture,
  isAndroidCapturing,
  startAndroidCapture,
  stopAndroidCapture,
} from "../simulator/android";
import {
  forceStopSimulatorCapture,
  isSimulatorCapturing,
  startSimulatorCapture,
  stopSimulatorCapture,
} from "../simulator/ios";
import { watchRemoteVideo } from "../simulator/remoteVideo";
import { onVideo } from "../simulator/videoForward";
import { TransferHub } from "../transfer/hub";
import { TAG_XFER } from "../transfer/protocol";
import { isTunnelPortAllowed } from "../tunnel/allowedPorts";
import { PortTunnelHub } from "../tunnel/hub";
import { TAG_TUNNEL } from "../tunnel/protocol";
import {
  agentAwaiting,
  dispatch,
  GatewayError,
  permissionKey,
  remoteClaudeAccounts,
  scopeSafeCapabilities,
  toRemoteAgentCapabilities,
  toRemoteAgentStatus,
  toRemoteDeviceState,
  unknownMethodError,
  type DeviceMediaController,
  type GatewayContext,
} from "./capabilities";
import { closeConnection, runInConnection } from "./connectionScope";
import { releaseConnection, releaseDevice } from "./deviceClaims";
import {
  guestChatIdentity,
  guestState,
  joinRoom,
  leaveGuest,
  say,
  setGuestTyping,
} from "./huddle";
import { toRemoteTranscriptDelta } from "./transcript";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Plaintext tag distinguishing JSON envelopes from binary media frames. */
const TAG_JSON = 0x00;
const TAG_MEDIA = 0x01;

/** Media message types (first header byte after the tag). */
const MEDIA_CONFIG = 0;
const MEDIA_FRAME = 1;
const MEDIA_JPEG = 2;

/** Drop delta frames once the socket's send buffer exceeds this (bytes). */
const BACKPRESSURE_LIMIT = 1_000_000;

let nextStreamId = 1;
function allocStreamId(): number {
  const id = nextStreamId;
  nextStreamId = (nextStreamId + 1) & 0xffff || 1;

  return id;
}

/** Build the binary body (after the media tag) for a config message. */
function buildConfigBody(streamId: number, config: H264Config): Uint8Array {
  const codec = encoder.encode(config.codec);
  const body = new Uint8Array(
    12 + 5 + codec.length + config.description.length,
  );
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_CONFIG);
  view.setUint8(1, 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, 0, true);
  view.setUint16(12, config.codedWidth, true);
  view.setUint16(14, config.codedHeight, true);
  view.setUint8(16, codec.length);
  body.set(codec, 17);
  body.set(config.description, 17 + codec.length);

  return body;
}

/** Build the binary body (after the media tag) for a frame message. */
function buildFrameBody(
  streamId: number,
  data: Uint8Array,
  keyFrame: boolean,
  timestamp: number,
): Uint8Array {
  const body = new Uint8Array(12 + data.length);
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_FRAME);
  view.setUint8(1, keyFrame ? 1 : 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, timestamp, true);
  body.set(data, 12);

  return body;
}

/** Build the binary body for a standalone JPEG frame (embedded browser). */
function buildJpegBody(
  streamId: number,
  data: Uint8Array,
  timestamp: number,
): Uint8Array {
  const body = new Uint8Array(12 + data.length);
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_JPEG);
  view.setUint8(1, 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, timestamp, true);
  body.set(data, 12);

  return body;
}

/**
 * Device video already rides the binary TAG_MEDIA channel, so mirroring these
 * IPC frames onto the raw path would send every frame twice.
 */
const VIDEO_CHANNEL_RE = /^(?:ios|android)_video_/;

/**
 * The subscription id a raw channel is scoped to, or null when it fans out to
 * every raw connection. Agent, terminal, git-runner and code-editor streams are
 * per-id so a desktop watching four agents doesn't receive a fifth's tokens (or
 * another PTY's, another run's progress, another session's diagnostics).
 */
function rawSubscriptionScope(channel: string): string | null {
  const agent = parseAgentChannel(channel);
  if (agent) {
    return agent.agentId;
  }
  const terminal = /^terminal:(?:data|exit):(.+)$/.exec(channel);
  if (terminal) {
    return `terminal:${terminal[1]}`;
  }
  const gitRun = /^git-runner:progress:(.+)$/.exec(channel);
  if (gitRun) {
    return `git-runner:${gitRun[1]}`;
  }
  // The code editor's streams: per search, and per session for file changes
  // and language-server traffic.
  const search = /^code:search:(.+)$/.exec(channel);
  if (search) {
    return `code-search:${search[1]}`;
  }
  const fileChanged = /^code:file-changed:(.+)$/.exec(channel);
  if (fileChanged) {
    return `code:${fileChanged[1]}`;
  }
  const lsp = /^lsp:(?:diagnostics|status):(.+)$/.exec(channel);

  return lsp ? `lsp:${lsp[1]}` : null;
}

/** Parsed agent channel, e.g. `agent:permission:<id>` → kind + agentId. */
function parseAgentChannel(
  channel: string,
): { kind: string; agentId: string } | null {
  const parts = channel.split(":");
  if (parts.length < 3 || parts[0] !== "agent") {
    return null;
  }

  return { kind: parts[1], agentId: parts.slice(2).join(":") };
}

/**
 * What an approved huddle guest gets: control-tier, so they can send messages,
 * answer the agent's permission prompts and drive the device — bounded to the
 * room by the scope. Never admin; `scopeSafeCapabilities` enforces that again.
 */
const GUEST_CAPABILITIES: Capability[] = ["monitor", "control"];

/** The scope of a guest that has not been approved: nothing at all. */
const EMPTY_SCOPE: GrantScope = { agent_ids: [], device_keys: [] };

/** One authenticated device: a Noise transport plus its subscriptions. */
/**
 * Session-list channels worth a refetch. Deliberately an allowlist: the
 * per-session firehose (`session:diff-changed:<id>`) shares the prefix and
 * would turn every keystroke an agent makes into a broadcast.
 */
const SESSION_LIST_CHANNELS = new Set([
  "session:commit-landed",
  "session:created",
  "session:delete-failed",
  "session:deleted",
  "session:merged",
  "session:progress",
  "session:updated",
  "session:volumes-changed",
  "session:worktrees-moved",
]);

/**
 * The repo a session broadcast is about. The payloads are a mix — a whole
 * session, a patch carrying an id, or the bare id of something already gone —
 * so this resolves what it can and says null for the rest.
 */
function repoRootFromBroadcast(args: unknown[]): string | null {
  const payload = args[0];
  if (typeof payload === "string") {
    return appState.sessions.get(payload)?.repo_root ?? null;
  }
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const record = payload as { id?: unknown; repo_root?: unknown };
  if (typeof record.repo_root === "string") {
    return record.repo_root;
  }

  return typeof record.id === "string"
    ? (appState.sessions.get(record.id)?.repo_root ?? null)
    : null;
}

/** The two halves of a session cipher a connection needs. */
export type FrameCipher = Pick<NoiseSession, "decrypt" | "encrypt">;

export interface DeviceConnectionOptions {
  /**
   * The local UI socket's connection: every tier including `host`, and both
   * the typed events (so the shared client stores work unchanged) and raw
   * broadcasts for everything the typed dialect doesn't cover.
   */
  console?: boolean;
  /** Methods answered before dispatch (`ui.*` on the local socket). */
  localRoute?: (method: string, params: unknown) => Promise<unknown> | null;
}

/**
 * Agent channels the typed dialect already carries. A console connection gets
 * those as typed events, so mirroring them raw would send each twice.
 */
const TYPED_AGENT_KINDS = new Set([
  "account",
  "capabilities",
  "event",
  "limit-resume",
  "limit-stall",
  "permission",
  "permission-cancel",
  "permission-resolved",
  "paused",
  "pinned",
  "queue",
  "status",
  "transcript",
]);

export class DeviceConnection implements DeviceMediaController {
  /** Identifies this connection for claims; a reconnect is a new holder. */
  readonly connectionId = crypto.randomUUID();
  private sendSeq = 0;
  private recvSeq = -1;
  private readonly subscriptions = new Set<string>();
  /** The `awaiting` each agent's last pushed status carried. */
  private readonly awaitingSent = new Map<
    string,
    RemoteAgentStatus["awaiting"]
  >();
  private readonly ctx: GatewayContext;
  /** Forward raw renderer broadcasts instead of typed events (admin devices). */
  private readonly raw: boolean;
  private readonly console: boolean;
  /**
   * An admin client that opted into the console's event shaping (the Mac app
   * driving a remote host). Events only — its tiers stay admin.
   */
  private typedEvents = false;
  private readonly localRoute: DeviceConnectionOptions["localRoute"];
  private closer: (() => void) | null = null;
  private bufferedProbe: (() => number) | null = null;
  /** Active screen streams for this connection, keyed by device id. */
  private readonly watched = new Map<
    string,
    { streamId: number; platform: RemotePlatform; unsub: () => void }
  >();
  /** Active embedded-browser streams for this connection, by session id. */
  private readonly watchedBrowsers = new Map<
    string,
    { streamId: number; unsub: () => void }
  >();
  /** Chunked file transfers in either direction, admin devices only. */
  private readonly transfers = new TransferHub({
    send: (body) => this.emitXfer(body),
    buffered: () => this.bufferedProbe?.() ?? 0,
  });
  /** Forwarded TCP connections to this host's ports: admin, or an embedder-allowed port. */
  private readonly tunnels = new PortTunnelHub({
    send: (body) => this.emitTagged(TAG_TUNNEL, body),
    buffered: () => this.bufferedProbe?.() ?? 0,
  });

  /**
   * Narrows this connection to one agent + device (a huddle guest). Mutable:
   * a guest socket starts with an empty scope and no capabilities, and the
   * host approving swaps in the room's scope on the live connection.
   */
  private scope?: GrantScope;
  /** Ephemeral key + room of a huddle guest; null for every paired device. */
  private guest: { devStaticPub: string; roomId: string | null } | null = null;

  constructor(
    readonly device: PairedDevice,
    private readonly session: FrameCipher,
    private readonly sink: (bytes: Uint8Array) => void,
    scope?: GrantScope,
    options: DeviceConnectionOptions = {},
  ) {
    this.scope = scope;
    this.console = !scope && Boolean(options.console);
    this.localRoute = options.localRoute;
    this.ctx = {
      device,
      connectionId: this.connectionId,
      outstandingPermissions: new Set(),
      media: this,
      ...(scope ? { scope } : {}),
      ...(this.console ? { console: true } : {}),
    };
    // An admin device is another desktop: it runs the real UI off the host's
    // own IPC channels, so it gets raw broadcasts rather than the typed mirrors
    // the phone and web clients render — sending both would double the stream.
    // A scoped grant is never admin, and raw broadcasts cannot be scoped.
    this.raw =
      this.console || (!scope && device.capabilities.includes("admin"));
  }

  /** Register how to tear down the underlying socket (set by the server). */
  setCloser(fn: () => void): void {
    this.closer = fn;
  }

  /** Probe the socket's outbound buffer, for backpressure-based frame dropping. */
  setBufferedProbe(fn: () => number): void {
    this.bufferedProbe = fn;
  }

  /**
   * Mark this socket as an unapproved huddle guest. It keeps no capabilities
   * and an empty scope, so `dispatch` refuses everything; `huddle.*` is all it
   * can reach until the host approves it.
   */
  markGuest(devStaticPub: string): void {
    this.guest = { devStaticPub, roomId: null };
  }

  isGuest(): boolean {
    return this.guest !== null;
  }

  /** A guest socket that has not yet presented a room token. */
  isUnjoinedGuest(): boolean {
    return this.guest !== null && this.guest.roomId === null;
  }

  /**
   * Approval — or the host swapping the room's device mid-huddle: install the
   * grant on the live connection. Run through `scopeSafeCapabilities` so a
   * scoped grant can never be admin.
   *
   * A narrowing re-grant has to take the old device with it: a stream already
   * running is never re-checked against the scope, so it would keep feeding
   * frames from a device this guest may no longer address.
   */
  applyGuestGrant(scope: GrantScope): void {
    this.device.capabilities = scopeSafeCapabilities(GUEST_CAPABILITIES);
    this.scope = scope;
    this.ctx.scope = scope;
    for (const deviceId of [...this.watched.keys()]) {
      if (!isDeviceInScope(scope, deviceId)) {
        this.unwatch(deviceId);
        releaseDevice(deviceId, this.connectionId);
      }
    }
    for (const sessionId of [...this.watchedBrowsers.keys()]) {
      if (!isBrowserInScope(scope, sessionId)) {
        this.unwatchBrowser(sessionId);
      }
    }
  }

  /**
   * Denial, revocation or the room ending: the grant goes first (so an in-
   * flight request can't land after the room closed), then the socket.
   */
  revokeGuestGrant(): void {
    this.device.capabilities = [];
    this.scope = EMPTY_SCOPE;
    this.ctx.scope = EMPTY_SCOPE;
    this.subscriptions.clear();
    this.close();
  }

  /** Push this guest its standing (approved, denied, room ended). */
  pushHuddleState(payload: HuddleStatePayload): void {
    this.pushEvent("huddle.state", null, payload);
  }

  /** Push this guest room chat — the backlog, or one new line. */
  pushHuddleChat(payload: HuddleChatPayload): void {
    this.pushEvent("huddle.chat", null, payload);
  }

  close(): void {
    this.closer?.();
  }

  /**
   * Release everything this connection held — screen streams and any device
   * claim. Called when the connection goes away, so a dropped client never
   * leaves a simulator locked to a socket that no longer exists.
   */
  dispose(): void {
    for (const deviceId of [...this.watched.keys()]) {
      this.unwatch(deviceId);
    }
    for (const sessionId of [...this.watchedBrowsers.keys()]) {
      this.unwatchBrowser(sessionId);
    }
    // A transfer cut off mid-flight must leave no partial behind.
    this.transfers.dispose();
    this.tunnels.dispose();
    if (this.guest?.roomId) {
      leaveGuest(this.guest.roomId, this.guest.devStaticPub);
    }
    releaseConnection(this.connectionId);
    closeConnection(this.connectionId);
  }

  // --- DeviceMediaController -------------------------------------------------

  async watch(deviceId: string, platform: RemotePlatform): Promise<number> {
    const existing = this.watched.get(deviceId);
    if (existing) {
      return existing.streamId;
    }

    if (platform === "ios") {
      await startSimulatorCapture(deviceId);
    } else {
      // Android capture is per-serial and ref-counted (like iOS). Acquiring a
      // ref starts the backend on first holder; multiple emulators — and
      // multiple viewers of one emulator — stream concurrently.
      await startAndroidCapture(deviceId);
    }

    const streamId = allocStreamId();
    log(`[remote] watch ${platform} ${deviceId} → stream ${String(streamId)}`);
    let loggedFirst = false;
    const onConfig = (config: H264Config): void =>
      this.emitMedia(buildConfigBody(streamId, config));
    const forward = (
      data: Uint8Array,
      keyFrame: boolean,
      timestamp: number,
    ): void => {
      if (!loggedFirst) {
        loggedFirst = true;
        log(
          `[remote] forwarding frames for ${deviceId} (stream ${String(streamId)})`,
        );
      }
      this.emitMedia(buildFrameBody(streamId, data, keyFrame, timestamp));
    };
    // The local UI socket gets the full-quality stream; anything over the
    // network shares the adaptive one, so a slow phone can't degrade it.
    const unsub = this.console
      ? onVideo(deviceId, {
          onConfig,
          onFrame: (data, keyFrame, timestamp) => {
            // Never drop config/keyframes; shed deltas under backpressure.
            if (
              !keyFrame &&
              this.bufferedProbe &&
              this.bufferedProbe() > BACKPRESSURE_LIMIT
            ) {
              return;
            }
            forward(data, keyFrame, timestamp);
          },
        })
      : watchRemoteVideo(deviceId, platform, {
          onConfig,
          onFrame: forward,
          buffered: () => this.bufferedProbe?.() ?? 0,
        });
    this.watched.set(deviceId, { streamId, platform, unsub });

    return streamId;
  }

  unwatch(deviceId: string): void {
    const entry = this.watched.get(deviceId);
    if (!entry) {
      return;
    }
    entry.unsub();
    this.watched.delete(deviceId);

    if (entry.platform === "ios") {
      stopSimulatorCapture(deviceId);
      // If no one else (the desktop view or another remote device) still holds
      // the capture, tear it down immediately rather than leaving the bridge
      // running through its grace period — a remote viewer that left the screen
      // shouldn't keep the simulator captured.
      if (!isSimulatorCapturing(deviceId)) {
        forceStopSimulatorCapture(deviceId);
      }
    } else {
      stopAndroidCapture(deviceId);
      // If no one else (the desktop grid/panel or another remote viewer) still
      // holds the capture, tear it down now rather than through the grace
      // period — a remote viewer that left shouldn't keep the emulator captured.
      if (!isAndroidCapturing(deviceId)) {
        forceStopAndroidCapture(deviceId);
      }
    }
  }

  watchBrowser(sessionId: string): number {
    const existing = this.watchedBrowsers.get(sessionId);
    if (existing) {
      return existing.streamId;
    }

    const streamId = allocStreamId();
    log(`[remote] watch browser ${sessionId} → stream ${String(streamId)}`);
    const unsub = onBrowserFrame(sessionId, (data, timestamp) => {
      // Every JPEG stands alone, so shedding under backpressure only costs
      // staleness — no reference chain to break, unlike H.264 deltas.
      if (this.bufferedProbe && this.bufferedProbe() > BACKPRESSURE_LIMIT) {
        return;
      }
      this.emitMedia(buildJpegBody(streamId, data, timestamp));
    });
    this.watchedBrowsers.set(sessionId, { streamId, unsub });

    return streamId;
  }

  unwatchBrowser(sessionId: string): void {
    const entry = this.watchedBrowsers.get(sessionId);
    if (!entry) {
      return;
    }
    entry.unsub();
    this.watchedBrowsers.delete(sessionId);
  }

  /** Handle one encrypted inbound frame from the transport. */
  async onFrame(cipher: Uint8Array): Promise<void> {
    let envelope: Envelope;
    try {
      const plain = this.session.decrypt(cipher);
      // Transfer chunks are handled synchronously, before any await, so the
      // socket's frame order is the order the receiver sees — the `end` message
      // always lands before the `transfer.complete` request that follows it.
      if (plain.length > 0 && plain[0] === TAG_XFER) {
        if (this.raw) {
          this.transfers.onBody(plain.subarray(1));
        }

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
        // Subscribing out of scope would leak another agent's transcript and —
        // via the forwarded prompts — let a guest answer its permissions.
        if (this.scope && !isAgentInScope(this.scope, envelope.agent_id)) {
          return;
        }
        this.subscriptions.add(envelope.agent_id);
        this.replayPendingPermissions(envelope.agent_id);
        this.replayDraft(envelope.agent_id);
      } else {
        this.subscriptions.delete(envelope.agent_id);
        this.awaitingSent.delete(envelope.agent_id);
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

  /** Ask the attached UI to do something only a window can. */
  pushPlatformRequest(request: PlatformRequest): void {
    this.pushEvent("platform.request", null, request);
  }

  /** Tell this device every address it could reach the desktop on. */
  pushEndpoints(endpoints: RemoteEndpoint[]): void {
    this.pushEvent("host.endpoints", null, { endpoints });
  }

  /** Pick the dialect a request belongs to: huddle, transfer, or the allowlist. */
  private async route(method: string, params: unknown): Promise<unknown> {
    const local = this.localRoute?.(method, params);
    if (local) {
      return await local;
    }
    if (isHuddleMethod(method)) {
      return this.handleHuddle(method, params);
    }
    if (method.startsWith("transfer.")) {
      return await this.handleTransfer(method, params);
    }
    if (method.startsWith("tunnel.")) {
      return await this.handleTunnel(method, params);
    }
    if (method === CONNECTION_TYPED_EVENTS) {
      return this.handleTypedEvents(params);
    }

    return await runInConnection(this.connectionId, () =>
      dispatch(method, params, this.ctx),
    );
  }

  /**
   * The huddle control plane: the only thing a pending guest may call.
   *
   * Presenting a valid token gets a guest a place in the queue and nothing
   * else — no agent, no transcript, no device — until the host approves them,
   * which is what mints the grant.
   */
  private handleHuddle(method: string, params: unknown): unknown {
    const guest = this.guest;
    if (!guest) {
      throw new GatewayError("capability_denied", `unknown method ${method}`);
    }
    if (method === "huddle.typing") {
      const typing = HuddleTypingParams.safeParse(params);
      if (!typing.success) {
        throw new GatewayError("bad_request", "invalid huddle.typing");
      }
      // Presence, not content: the store refuses anyone it hasn't approved, so
      // a pending guest cannot announce itself into an approved guest's UI.
      if (guest.roomId) {
        setGuestTyping(guest.roomId, guest.devStaticPub, typing.data.typing);
      }

      return {};
    }
    if (method === "huddle.say") {
      const said = HuddleSayParams.safeParse(params);
      if (!said.success) {
        throw new GatewayError("bad_request", "invalid huddle.say");
      }
      // Speaking is for the people the host let in. An unapproved guest has no
      // identity in the room, so it has nothing to say as.
      const who = guest.roomId
        ? guestChatIdentity(guest.roomId, guest.devStaticPub)
        : null;
      if (!who || !guest.roomId) {
        throw new GatewayError("capability_denied", "not in this huddle");
      }
      say(guest.roomId, { ...who, text: said.data.text });

      return {};
    }
    if (method === "huddle.state") {
      const state = guest.roomId
        ? guestState(guest.roomId, guest.devStaticPub)
        : null;
      if (!state) {
        throw new GatewayError("not_found", "not in a huddle");
      }

      return state;
    }
    const parsed = HuddleJoinParams.safeParse(params);
    if (!parsed.success) {
      throw new GatewayError("bad_request", "invalid huddle.join");
    }
    // The claim overlay names the holder, so the guest's chosen label has to
    // land on the device record too, not just in the room's guest list.
    this.device.label = parsed.data.label ?? "Guest";
    const outcome = joinRoom(
      parsed.data.token,
      guest.devStaticPub,
      parsed.data.label ?? "Guest",
      {
        connectionId: this.connectionId,
        grant: (scope) => this.applyGuestGrant(scope),
        revoke: () => this.revokeGuestGrant(),
        notify: (payload) => this.pushHuddleState(payload),
        chat: (payload) => this.pushHuddleChat(payload),
      },
      parsed.data.client_id,
    );
    if (!outcome.ok) {
      throw outcome.reason === "denied"
        ? new GatewayError("capability_denied", "not approved for this huddle")
        : new GatewayError("not_found", "no such huddle");
    }
    guest.roomId = outcome.room_id;

    return outcome.payload;
  }

  /**
   * The `transfer.*` control plane.
   *
   * Transport machinery rather than a command: it manipulates this socket's own
   * state, so it never reaches the command registry. Gated on `admin`, the same
   * tier `upload_session_attachment`, `read_file` and `write_file` carry — a
   * monitor/control client has no business writing to the host's disk.
   */
  private async handleTransfer(
    method: string,
    params: unknown,
  ): Promise<unknown> {
    if (!this.raw) {
      throw new GatewayError(
        "capability_denied",
        "device lacks 'admin' capability",
      );
    }
    const p = (params ?? {}) as Record<string, unknown>;
    switch (method) {
      case "transfer.upload.open":
        return await this.transfers.openUpload({
          purpose: p.purpose === "file" ? "file" : "attachment",
          session_id: String(p.session_id ?? ""),
          name: String(p.name ?? ""),
          size: Number(p.size ?? -1),
        });
      case "transfer.upload.complete":
        return await this.transfers.completeUpload(Number(p.transfer_id));
      case "transfer.download.open":
        return await this.transfers.openDownload({
          session_id: String(p.session_id ?? ""),
          path: String(p.path ?? ""),
        });
      case "transfer.abort":
        this.transfers.abort(Number(p.transfer_id));

        return null;
      default:
        throw unknownMethodError("capability_denied", method);
    }
  }

  /**
   * The `tunnel.*` control plane: forward a client's loopback connection to a
   * port on this host. Admin only — it reaches anything listening here — except
   * the ports an embedder allowed (`allowTunnelPort`), open to unscoped control devices.
   */
  private async handleTunnel(
    method: string,
    params: unknown,
  ): Promise<unknown> {
    const p = (params ?? {}) as Record<string, unknown>;
    if (!this.raw && !this.mayTunnelTo(method, p.port)) {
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

  private mayTunnelTo(method: string, port: unknown): boolean {
    if (
      this.scope ||
      this.guest ||
      !this.device.capabilities.includes("control")
    ) {
      return false;
    }

    // Closing only ever reaches tunnels this connection opened.
    return (
      method === "tunnel.close" ||
      (typeof port === "number" && isTunnelPortAllowed(port))
    );
  }

  /** `connection.typed_events`: raw (admin) connections only. */
  private handleTypedEvents(params: unknown): unknown {
    if (!this.raw) {
      throw new GatewayError(
        "capability_denied",
        "device lacks 'admin' capability",
      );
    }
    const parsed = ConnectionTypedEventsParams.safeParse(params);
    if (!parsed.success) {
      throw new GatewayError("bad_request", "invalid connection.typed_events");
    }
    this.typedEvents = parsed.data.on;

    return {};
  }

  /** Whether this connection gets the typed mirror alongside raw broadcasts. */
  private get typed(): boolean {
    return this.console || this.typedEvents;
  }

  /**
   * Mirror a renderer broadcast verbatim. Subscription-scoped channels (agents,
   * terminals) are dropped unless this connection asked for that id; everything
   * else — session/project/git/device changes, notifications — fans out.
   */
  private forwardRawBroadcast(channel: string, args: unknown[]): void {
    if (VIDEO_CHANNEL_RE.test(channel)) {
      return;
    }
    const scope = rawSubscriptionScope(channel);
    if (scope !== null && !this.subscriptions.has(scope)) {
      return;
    }
    if (this.typed) {
      const agent = parseAgentChannel(channel);
      if (agent && TYPED_AGENT_KINDS.has(agent.kind)) {
        return;
      }
    }
    this.pushEvent("ipc", null, { channel, args });
  }

  /**
   * Keep `outstandingPermissions` accurate on raw connections too — the typed
   * `permission.respond` method validates against it, and an admin device may
   * answer a prompt through either dialect.
   */
  private trackPermissions(channel: string, args: unknown[]): void {
    const parsed = parseAgentChannel(channel);
    const toolUseId = (args[0] as { tool_use_id?: string } | undefined)
      ?.tool_use_id;
    if (!parsed || !toolUseId) {
      return;
    }
    const key = permissionKey(parsed.agentId, toolUseId);
    if (parsed.kind === "permission") {
      this.ctx.outstandingPermissions.add(key);
    } else if (
      parsed.kind === "permission-cancel" ||
      parsed.kind === "permission-resolved"
    ) {
      this.ctx.outstandingPermissions.delete(key);
    }
  }

  /** Forward a tapped renderer broadcast to this device, if relevant. */
  handleBroadcast(channel: string, args: unknown[]): void {
    if (channel === "session:deleted" && typeof args[0] === "string") {
      this.tunnels.closeSession(args[0]);
    }
    if (this.raw) {
      this.trackPermissions(channel, args);
      this.forwardRawBroadcast(channel, args);
      if (!this.typed) {
        return;
      }
    }

    // User-facing notifications go to every connected device, regardless of
    // which agent it happens to be subscribed to — that's the whole point.
    if (channel === "remote:notification") {
      const p = args[0] as
        | Pick<RemoteNotificationPayload, "agent_id" | "kind" | "teammate_id">
        | undefined;
      const agentId = p?.agent_id ?? null;
      // "Every device" stops at the scope: a guest is told about its own
      // agent, not about everything else happening on the host.
      if (this.scope && (!agentId || !isAgentInScope(this.scope, agentId))) {
        return;
      }
      // A category the device muted is never sent, not merely hidden there.
      if (p && !wantsNotification(this.device.notifications, p)) {
        return;
      }
      this.pushEvent("notification", agentId, p);

      return;
    }

    // The hinge and orientation move from Device Hub or an agent's conductor
    // call as easily as from a client, and a client that trusted its own last
    // write would present the stream the wrong way up until the next tap.
    if (channel === "simulator_device_state") {
      const state = args[0] as SimulatorDeviceState | undefined;
      if (!state || !this.watched.has(state.udid)) {
        return;
      }
      this.pushEvent("device.state", null, toRemoteDeviceState(state));

      return;
    }

    // Losing the device claim is otherwise invisible to a typed client until
    // its next HID event comes back capability_denied.
    if (channel === "devices:claim-changed") {
      const deviceId = (args[0] as { device_id?: string } | undefined)
        ?.device_id;
      if (this.scope && (!deviceId || !isDeviceInScope(this.scope, deviceId))) {
        return;
      }
      this.pushEvent("device.claim", null, args[0]);

      return;
    }

    // Session and project lists have no other way to learn they went stale:
    // the typed client holds them and nothing in the agent channels mentions
    // them. A guest is skipped — it was handed one agent, not the tree.
    // `session:status:<id>` is the only signal that setup finished (or failed),
    // so without it a typed client shows the session initializing forever.
    const statusOf = /^session:status:(.+)$/.exec(channel)?.[1];
    if (SESSION_LIST_CHANNELS.has(channel) || statusOf) {
      if (!this.scope) {
        this.pushEvent("sessions.changed", null, {
          repo_root: statusOf
            ? (appState.sessions.get(statusOf)?.repo_root ?? null)
            : repoRootFromBroadcast(args),
        });
      }

      return;
    }
    if (channel === "project:added" || channel === "project:removed") {
      if (!this.scope) {
        this.pushEvent("projects.changed", null, {});
      }

      return;
    }

    if (channel === "project:clone") {
      if (!this.scope) {
        this.pushEvent("projects.clone", null, args[0]);
      }

      return;
    }

    // A rate limit landing, a login finishing in the host's browser, or the
    // active account moving all show up here. Push the new list rather than a
    // bare "it changed" — the account screen should update, not refetch.
    if (channel === "claude-auth:accounts-changed") {
      if (!this.scope) {
        this.pushEvent("claude_accounts.changed", null, remoteClaudeAccounts());
      }

      return;
    }

    if (channel === "usage:limits-changed") {
      if (!this.scope) {
        this.pushEvent("usage_limits.changed", null, args[0]);
      }

      return;
    }

    // The browser callback fires on this machine, so a phone can only finish a
    // sign-in by pasting a code — it has to be told one is wanted, and told
    // when the attempt is over rather than left staring at a spinner.
    if (channel === "claude-auth:login-needs-code") {
      if (!this.scope) {
        this.pushEvent("claude_accounts.login", null, {
          pending: true,
          needs_code: true,
        });
      }

      return;
    }
    if (channel === "claude-auth:login-result") {
      if (!this.scope) {
        const p = args[0] as { ok?: boolean; error?: string } | undefined;
        this.pushEvent("claude_accounts.login", null, {
          pending: false,
          needs_code: false,
          ok: Boolean(p?.ok),
          ...(p?.error ? { error: p.error } : {}),
        });
      }

      return;
    }

    // A typed reader following a terminal; guests can't subscribe to one, and
    // a raw connection already got the channel itself.
    const terminal = /^terminal:(data|exit):(.+)$/.exec(channel);
    if (terminal) {
      const [, kind, terminalId] = terminal;
      if (!this.raw && this.subscriptions.has(`terminal:${terminalId}`)) {
        this.pushEvent(
          kind === "data" ? "terminal.data" : "terminal.exit",
          null,
          kind === "data"
            ? { terminal_id: terminalId, data: args[0] }
            : { terminal_id: terminalId, exit_code: args[0] },
        );
      }

      return;
    }

    // A typed reader following a worktree search it subscribed to.
    const search = /^code:search:(.+)$/.exec(channel);
    if (search) {
      if (!this.raw && this.subscriptions.has(`code-search:${search[1]}`)) {
        this.pushEvent("files.search", null, args[0]);
      }

      return;
    }

    const parsed = parseAgentChannel(channel);
    if (!parsed) {
      return;
    }
    const { kind, agentId } = parsed;
    if (!this.subscriptions.has(agentId)) {
      return;
    }

    switch (kind) {
      case "event":
        this.pushEvent("agent.event", agentId, {
          agent_id: agentId,
          event: args[0],
        });
        break;
      case "transcript": {
        const delta = args[0] as AgentTranscriptDelta;
        const meta = liveMeta(agentId);
        if (!meta) {
          break;
        }
        this.pushEvent(
          "agent.transcript",
          agentId,
          toRemoteTranscriptDelta(delta, meta),
        );
        // The status carries the title lists show, and what the agent awaits:
        // a question answered mid-turn changes no runner state.
        if (
          (delta.meta && "title" in delta.meta) ||
          agentAwaiting(agentId) !== this.awaitingSent.get(agentId)
        ) {
          this.pushAgentStatus(agentId);
        }
        break;
      }
      case "draft": {
        const { draft } = args[0] as AgentDraftEvent;
        this.pushEvent("agent.draft", agentId, { agent_id: agentId, draft });
        break;
      }
      case "status":
        this.pushAgentStatus(agentId);
        break;
      // The pending continue rides on the status, so late joiners see it too.
      case "account":
      case "limit-resume":
      case "limit-stall":
      case "paused":
      case "pinned":
        this.pushAgentStatus(agentId);
        break;
      case "queue":
        this.pushEvent("agent.queue", agentId, {
          agent_id: agentId,
          messages: args[0],
        });
        break;
      case "capabilities": {
        const init = appState.agents.get(agentId)?.handle.initializeResponse();
        if (init) {
          this.pushEvent(
            "agent.capabilities",
            agentId,
            toRemoteAgentCapabilities(init),
          );
        }
        break;
      }
      case "permission": {
        const p = args[0] as PermissionRequestPayload;
        this.ctx.outstandingPermissions.add(
          permissionKey(agentId, p.tool_use_id),
        );
        this.pushEvent("permission.request", agentId, {
          agent_id: agentId,
          tool_use_id: p.tool_use_id,
          tool_name: p.tool_name,
          tool_input: p.tool_input,
        });
        this.pushAgentStatus(agentId);
        break;
      }
      // Answered — by this device, another client, or the host's own window.
      // Every attached client must drop the prompt, not just the responder.
      case "permission-resolved":
      case "permission-cancel": {
        const p = args[0] as { tool_use_id: string };
        this.ctx.outstandingPermissions.delete(
          permissionKey(agentId, p.tool_use_id),
        );
        this.pushEvent("permission.cancel", agentId, {
          agent_id: agentId,
          tool_use_id: p.tool_use_id,
        });
        this.pushAgentStatus(agentId);
        break;
      }
    }
  }

  /**
   * Re-forward prompts already pending when this device (re)subscribes so a
   * late-joining or reconnected device can answer them; without this the reply
   * is rejected as "no such outstanding prompt" since `outstandingPermissions`
   * is per-connection and only filled by live events.
   */
  private replayPendingPermissions(agentId: string): void {
    const pending = appState.agentPendingPermissions.get(agentId);
    if (!pending) {
      return;
    }
    for (const p of pending.values()) {
      this.ctx.outstandingPermissions.add(
        permissionKey(agentId, p.tool_use_id),
      );
      this.pushEvent("permission.request", agentId, {
        agent_id: agentId,
        tool_use_id: p.tool_use_id,
        tool_name: p.tool_name,
        tool_input: p.tool_input,
      });
    }
  }

  /** A viewer joining mid-reply gets the block so far, not just what follows. */
  private replayDraft(agentId: string): void {
    const draft = currentDraft(agentId);
    if (draft) {
      this.pushEvent("agent.draft", agentId, { agent_id: agentId, draft });
    }
  }

  /** Re-publish an agent's status so `awaiting` tracks prompts appearing and
   *  being answered, not just runner state changes. */
  private pushAgentStatus(agentId: string): void {
    const agent = appState.agents.get(agentId);
    if (agent) {
      const status = toRemoteAgentStatus(agent);
      this.awaitingSent.set(agentId, status.awaiting);
      this.pushEvent("agent.status", agentId, status);
    }
  }

  private pushEvent(
    event: RemoteEventType,
    agentId: string | null,
    payload: unknown,
  ): void {
    // Validate our own outgoing payload against the shared schema — a bug that
    // leaks an unexpected field is caught here rather than shipped.
    const schema = EventPayloads[event];
    const parsed = schema.safeParse(payload);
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
    const json = encoder.encode(JSON.stringify(envelope));
    const plain = new Uint8Array(1 + json.length);
    plain[0] = TAG_JSON;
    plain.set(json, 1);
    this.sink(this.session.encrypt(plain));
  }

  /** Send a binary media message (config/frame) on the same encrypted channel. */
  private emitMedia(body: Uint8Array): void {
    const plain = new Uint8Array(1 + body.length);
    plain[0] = TAG_MEDIA;
    plain.set(body, 1);
    this.sink(this.session.encrypt(plain));
  }

  /** Send one transfer chunk on the same encrypted channel. */
  private emitXfer(body: Uint8Array): void {
    this.emitTagged(TAG_XFER, body);
  }

  private emitTagged(tag: number, body: Uint8Array): void {
    const plain = new Uint8Array(1 + body.length);
    plain[0] = tag;
    plain.set(body, 1);
    this.sink(this.session.encrypt(plain));
  }
}

/**
 * The ephemeral, never-persisted device record behind a guest socket. It is
 * shaped like a `PairedDevice` so the connection machinery is unchanged, but it
 * is not one: it never reaches `deviceStore`, and every writer there is a
 * no-op for an id it does not know.
 */
function guestDevice(devStaticPub: string): PairedDevice {
  return {
    device_id: `guest:${crypto.randomUUID()}`,
    label: "Guest",
    dev_static_pub: devStaticPub,
    capabilities: [],
    created_at: Date.now(),
    last_seen: null,
  };
}

/**
 * A browser that handshook with a key we have never seen. It gets a socket and
 * nothing else: no capabilities, an empty scope, and only `huddle.*` reachable
 * until it presents a room token and the host approves it.
 */
export function createGuestConnection(
  devStaticPub: string,
  session: NoiseSession,
  sink: (bytes: Uint8Array) => void,
): DeviceConnection {
  const conn = new DeviceConnection(
    guestDevice(devStaticPub),
    session,
    sink,
    EMPTY_SCOPE,
  );
  conn.markGuest(devStaticPub);

  return conn;
}

// --- Registry + broadcast tap ----------------------------------------------

const connections = new Set<DeviceConnection>();
let untap: (() => void) | null = null;

/** Notified whenever the live connection set changes (connect/disconnect). */
let connectionsChanged: (() => void) | null = null;
export function setConnectionsChangedListener(cb: (() => void) | null): void {
  connectionsChanged = cb;
}

/** Device IDs with a live connection right now. */
export function getConnectedDeviceIds(): string[] {
  return [
    ...new Set(
      [...connections]
        .filter((c) => !c.isGuest())
        .map((c) => c.device.device_id),
    ),
  ];
}

/** Register a live device connection so it receives forwarded events. */
export function addConnection(conn: DeviceConnection): void {
  connections.add(conn);
  if (!untap) {
    untap = addHostEventSink((channel, args) => {
      for (const c of connections) {
        c.handleBroadcast(channel, args);
      }
    });
  }
  connectionsChanged?.();
}

export function removeConnection(conn: DeviceConnection): void {
  conn.dispose();
  connections.delete(conn);
  if (connections.size === 0 && untap) {
    untap();
    untap = null;
  }
  connectionsChanged?.();
}

/** Close any live connection for a device (called on revoke). */
export function disconnectDevice(deviceId: string): void {
  for (const c of connections) {
    if (c.device.device_id === deviceId) {
      c.close();
    }
  }
}

/**
 * Announce the desktop's addresses to every live device. Called when a tunnel
 * comes up or dies so phones learn new routes without re-pairing.
 */
export function broadcastEndpoints(endpoints: RemoteEndpoint[]): void {
  for (const c of connections) {
    c.pushEndpoints(endpoints);
  }
}

/** Drop every connection (kill-switch / shutdown). */
export function clearConnections(): void {
  for (const c of connections) {
    c.dispose();
  }
  connections.clear();
  if (untap) {
    untap();
    untap = null;
  }
}
