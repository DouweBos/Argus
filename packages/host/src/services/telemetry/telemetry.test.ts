/**
 * Consent outlives the process: whatever a client last set is applied at the
 * next boot, before any client attaches to say it again.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("telemetry consent", () => {
  let home: string;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-telemetry-"));
    vi.stubEnv("ARGUS_HOME", home);
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("is stored when a client sets it and applied at the next boot", async () => {
    const first = await import("./telemetry");
    first.setTelemetryMode("full");
    const { loadAppSettings } = await import("../appSettings/store");
    expect(loadAppSettings().telemetry_mode).toBe("full");

    vi.resetModules();
    const next = await import("./telemetry");
    expect(next.getTelemetryMode()).toBe("presence");
    next.initTelemetry();
    expect(next.getTelemetryMode()).toBe("full");
  });

  it("doesn't store a choice nobody made", async () => {
    const telemetry = await import("./telemetry");
    telemetry.initTelemetry();
    const { loadAppSettings } = await import("../appSettings/store");
    expect(loadAppSettings().telemetry_mode).toBeUndefined();
  });
});

describe("heartbeat platform", () => {
  it("names Windows and Linux and leaves a Mac out", async () => {
    const { heartbeatPlatform } = await import("./telemetry");
    expect(heartbeatPlatform("win32")).toBe("windows");
    expect(heartbeatPlatform("linux")).toBe("linux");
    expect(heartbeatPlatform("darwin")).toBeUndefined();
  });
});

describe("product", () => {
  let home: string;
  const sent: { event: string; properties?: Record<string, unknown> }[] = [];

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-telemetry-"));
    sent.length = 0;
    vi.stubEnv("ARGUS_HOME", home);
    vi.stubEnv("POSTHOG_KEY", "phc_test");
    vi.resetModules();
    vi.doMock("posthog-node", () => ({
      PostHog: class {
        capture(message: (typeof sent)[number]) {
          sent.push(message);
        }
        flush() {
          return Promise.resolve();
        }
      },
    }));
  });

  afterEach(() => {
    vi.doUnmock("posthog-node");
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("marks every event as Argus's, the heartbeat and errors too", async () => {
    const telemetry = await import("./telemetry");
    telemetry.initTelemetry();
    telemetry.setTelemetryMode("full");
    telemetry.captureFromClient("app_error", { scope: "x", product: "other" });
    telemetry.captureException(new Error("boom"));
    telemetry.captureFeedback("hi");

    expect(sent.map((m) => m.event)).toEqual(
      expect.arrayContaining([
        "$pageview",
        "app_launched",
        "app_error",
        "$exception",
        "user_feedback",
      ]),
    );
    expect(sent.filter((m) => m.properties?.product !== "argus")).toEqual([]);
  });
});
