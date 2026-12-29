/**
 * Host telemetry. Sends anonymous feature-usage and crash/error events
 * to PostHog. Privacy rules:
 *
 * - Distinct id is a random UUID stored under `~/.argus/telemetry-id`.
 *   Never linked to any user account or system identifier.
 * - No autocapture, no session recording, no IP, no PII in props.
 * - Two modes (`presence` / `full`) — a client sets the user's choice via
 *   `telemetry_set_mode`; the host keeps it in `app-settings.json` and applies
 *   it at the next boot before any client attaches. `presence` is the floor: a single
 *   anonymous heartbeat per launch (no baseProps merge, no errors, no
 *   feedback); `full` enables the whole event catalogue.
 * - Off when `POSTHOG_KEY` is not configured. The key is inlined into the
 *   host bundle at build time by `build-host.mjs` via esbuild `define`;
 *   reading `process.env` at runtime in a packaged app would always be
 *   empty, which is exactly the bug this avoids.
 */
import { scrubPaths } from "@argus/client-core";
import type {
  EventArgs,
  EventMap,
  EventName,
} from "@argus/host/telemetryEvents";
import { setTelemetrySink } from "@argus/host-kit";
import os from "node:os";
import { PostHog } from "posthog-node";
import { createLogger, setErrorSink } from "@argus/host/logger";
import { hostPlatform } from "@argus/host/platform";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import { getAnonymousId } from "./anonymousId";

const log = createLogger("telemetry");

const API_KEY = process.env.POSTHOG_KEY ?? "";
const HOST = process.env.POSTHOG_HOST || "https://eu.i.posthog.com";
// The PostHog project is shared by several apps; this tells Argus's events apart.
export const PRODUCT = "argus";

export type TelemetryMode = "full" | "presence";

let client: PostHog | null = null;
// Presence is the floor until the user's stored choice is applied at boot.
let mode: TelemetryMode = "presence";
let distinctId = "";
/** Boot-time events held until the user's consent arrives from a UI. */
const deferred: (() => void)[] = [];

/** Every event leaves through here, so none goes out without `product`. */
function post(message: Parameters<PostHog["capture"]>[0]): void {
  client?.capture({
    ...message,
    properties: { ...message.properties, product: PRODUCT },
  });
}

function baseProps(): Record<string, boolean | number | string> {
  return {
    app_version: hostPlatform().appVersion(),
    is_packaged: hostPlatform().isPackaged(),
    platform: process.platform,
    arch: process.arch,
    os_release: os.release(),
    node_version: process.versions.node,
  };
}

export function initTelemetry(): void {
  distinctId = getAnonymousId();

  // eslint-disable-next-line no-constant-condition, no-constant-binary-expression
  if (false && !hostPlatform().isPackaged()) {
    log.info("disabled — dev build");

    return;
  }

  if (!API_KEY) {
    log.info("disabled — no POSTHOG_KEY configured");
    mode = storedTelemetryMode();

    return;
  }

  client = new PostHog(API_KEY, {
    host: HOST,
    // Argus is low-volume — flush every event immediately so we don't lose
    // batches when the user quits before the 10s interval ticks.
    flushAt: 1,
    flushInterval: 0,
    disableGeoip: true,
  });
  log.info(`initialized; host=${HOST}`);

  // Once per process: PostHog defines DAU as "users with a `$pageview`", so
  // this is what makes presence-only installs countable at all.
  captureHeartbeat();

  process.on("uncaughtException", (err) => {
    captureException(err, { source: "uncaughtException" });
  });
  process.on("unhandledRejection", (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    captureException(err, { source: "unhandledRejection" });
  });

  // Forward `log.error(...)` calls to PostHog as `app_error` so caught errors
  // — which never reach the unhandledException path — still get visibility.
  setErrorSink((scope, args) => {
    capture("app_error", {
      scope: scope ?? "",
      message: scrubPaths(formatLogArgs(args)),
    });
  });

  // The user's choice from last run, so events the host raises at boot are
  // sent (or not) before any client has attached to say so again.
  if (storedTelemetryMode() === "full") {
    setTelemetryMode("full");
  }
}

function storedTelemetryMode(): TelemetryMode {
  return loadAppSettings().telemetry_mode === "full" ? "full" : "presence";
}

export function setTelemetryMode(next: TelemetryMode): void {
  if (loadAppSettings().telemetry_mode !== next) {
    saveAppSettings({ telemetry_mode: next });
  }
  if (next === mode) {
    return;
  }
  log.info(`setTelemetryMode(${mode} -> ${next})`);

  if (next === "full") {
    mode = "full";
    capture("app_launched");
    capture("telemetry_enabled");
    for (const send of deferred.splice(0)) {
      send();
    }

    return;
  }

  // full → presence: record the downgrade before the gate closes.
  capture("telemetry_disabled");
  mode = "presence";
  client?.flush().catch(() => undefined);
}

export function getTelemetryMode(): TelemetryMode {
  return mode;
}

export function isTelemetryEnabled(): boolean {
  return mode === "full";
}

/**
 * Whether the build has a PostHog key inlined (and therefore the main
 * process is capable of delivering events at all). Renderer asks for this
 * at boot so `getFeedbackUnavailableReason()` can tell the user up front
 * that messages can't be delivered.
 */
export function isTelemetryConfigured(): boolean {
  return Boolean(client);
}

export function capture<N extends EventName>(
  event: N,
  ...rest: EventArgs<N>
): void {
  if (!client) {
    log.info(`drop ${event}: client not initialized (no POSTHOG_KEY?)`);

    return;
  }
  if (mode === "presence") {
    // Presence-only mode: nothing escapes except the once-per-launch
    // heartbeat, which goes through `captureHeartbeat()` directly (it's a
    // `$pageview`, not a typed catalog event).
    log.info(`drop ${event}: presence mode`);

    return;
  }
  const props = (rest[0] ?? {}) as EventMap[N] & Record<string, unknown>;
  try {
    post({
      distinctId,
      event,
      properties: { ...baseProps(), ...props },
    });
    log.info(`capture ${event}`);
  } catch (e) {
    log.warn("capture failed", e);
  }
}

/**
 * `capture` for events the host records at boot, before any UI has told it
 * the user's consent: sent once telemetry turns full, dropped if it never does.
 */
export function captureWhenEnabled<N extends EventName>(
  event: N,
  ...rest: EventArgs<N>
): void {
  if (mode === "full") {
    capture(event, ...rest);

    return;
  }
  deferred.push(() => capture(event, ...rest));
}

/**
 * Send the once-per-launch DAU heartbeat. PostHog defines DAU as the count
 * of users with a `$pageview` event, so the heartbeat has to be a
 * `$pageview` (not a custom event) to make presence-only users countable.
 *
 * Bypasses `baseProps()` so we don't leak OS / arch / Node version for
 * presence-only users — the only properties attached are `app_version`,
 * the minimum useful signal for "are old builds still in the wild?", and on
 * Windows and Linux `platform`. The path is a fixed `argus:///` literal that contains no
 * project / session / org / PR identifiers.
 */
/**
 * The heartbeat's `platform`: only Windows and Linux, so Argus for Windows and
 * Linux can be counted apart. A Mac's heartbeat stays as it was.
 */
export function heartbeatPlatform(
  platform: NodeJS.Platform,
): "linux" | "windows" | undefined {
  if (platform === "win32") {
    return "windows";
  }

  return platform === "linux" ? "linux" : undefined;
}

function captureHeartbeat(): void {
  if (!client) {
    return;
  }
  try {
    post({
      distinctId,
      event: "$pageview",
      properties: {
        $current_url: "argus:///",
        $pathname: "/",
        app_version: hostPlatform().appVersion(),
        source: "heartbeat",
        ...(heartbeatPlatform(process.platform)
          ? { platform: heartbeatPlatform(process.platform) }
          : {}),
      },
    });
    log.info("capture $pageview (heartbeat)");
  } catch (e) {
    log.warn("captureHeartbeat failed", e);
  }
}

/**
 * Best-effort string for log.error args — keep just enough to triage in
 * PostHog without dragging arbitrary object trees over the wire.
 */
function formatLogArgs(args: unknown[]): string {
  return args
    .slice(0, 4)
    .map((a) => {
      if (a instanceof Error) {
        return a.stack ?? `${a.name}: ${a.message}`;
      }
      if (typeof a === "string") {
        return a;
      }
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(" ")
    .slice(0, 2000);
}

export function captureException(
  err: unknown,
  props: Record<string, unknown> = {},
): void {
  // Errors only flow in full mode — presence-only users explicitly chose to
  // not share usage details, and stack traces can leak file paths even after
  // scrubbing.
  if (mode !== "full" || !client) {
    return;
  }
  const error = err instanceof Error ? err : new Error(String(err));
  try {
    post({
      distinctId,
      event: "$exception",
      properties: {
        ...baseProps(),
        ...props,
        $exception_type: error.name,
        $exception_message: scrubPaths(error.message),
        $exception_stack_trace_raw: error.stack
          ? scrubPaths(error.stack)
          : undefined,
        $exception_level: "error",
      },
    });
  } catch (e) {
    log.warn("captureException failed", e);
  }
}

/**
 * Send a free-form `user_feedback` event with PostHog's `$set_once` magic
 * so the person profile is flagged as having submitted feedback at least
 * once. Bypasses the typed event catalog because the prop shape is bespoke.
 */
export function captureFeedback(message: string): void {
  if (!client) {
    log.info("drop user_feedback: client not initialized");

    return;
  }
  if (mode !== "full") {
    log.info("drop user_feedback: telemetry not in full mode");

    return;
  }
  try {
    post({
      distinctId,
      event: "user_feedback",
      properties: {
        ...baseProps(),
        $set_once: { has_submitted_feedback: true },
        message,
      },
    });
    log.info("capture user_feedback");
  } catch (e) {
    log.warn("captureFeedback failed", e);
  }
}

export interface TelemetryInit {
  distinctId: string;
  mode: TelemetryMode;
  configured: boolean;
  appVersion: string;
}

/** What a client needs at boot to mirror the host's telemetry state. */
export function getTelemetryInit(): TelemetryInit {
  return {
    distinctId: getAnonymousId(),
    mode,
    configured: isTelemetryConfigured(),
    appVersion: hostPlatform().appVersion(),
  };
}

/**
 * Forward an event a client captured. The client type-checks it against the
 * event catalog; on the wire it is opaque, so it is trusted as-is.
 */
export function captureFromClient(
  event: string,
  props: Record<string, unknown>,
): void {
  capture(event as EventName, props as never);
}

// The extracted packages capture through host-kit; their names are in `EventMap` too.
setTelemetrySink((event, props) => captureFromClient(event, props ?? {}));

/** Report an error a client caught, rebuilt from its message and stack. */
export function captureClientException(
  message: string,
  stack: string | undefined,
  props: Record<string, unknown>,
): void {
  const err = new Error(message);
  if (stack) {
    err.stack = stack;
  }
  captureException(err, props);
}

export async function shutdownTelemetry(): Promise<void> {
  if (!client) {
    return;
  }
  try {
    await client.shutdown();
  } catch {
    // best effort
  }
  client = null;
}
