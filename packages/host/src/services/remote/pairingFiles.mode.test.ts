/**
 * The files a pairing code is handed over in are owner-only, including when an
 * earlier run left one behind with a looser mode.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const home = vi.hoisted(() => ({ dir: "" }));
vi.mock("@argus/host/lib/argusHome", () => ({ argusHomeDir: () => home.dir }));
vi.mock("../../lib/argusHome", () => ({ argusHomeDir: () => home.dir }));
vi.mock("./pairing", () => ({
  startPairing: vi.fn(async () => ({ pairingCode: "CODE", qrPayload: "{}" })),
  confirmPairing: vi.fn(async () => undefined),
  cancelPairing: vi.fn(),
}));
vi.mock("@argus/host/services/remote/pairing", () => ({
  startPairing: vi.fn(async () => ({ pairingCode: "CODE", qrPayload: "{}" })),
  confirmPairing: vi.fn(async () => undefined),
  cancelPairing: vi.fn(),
}));
vi.mock("@argus/host/services/remote/localGatewayServer", () => ({
  isGatewayOnLan: () => true,
}));
vi.mock("@argus/host/services/remote/remoteService", () => ({
  getPublicUrl: () => null,
  getLanUrl: () => "ws://10.0.0.2:1",
  LOCAL_GATEWAY_PORT: 1,
}));

const { startDevTrust, stopDevTrust } = await import("./devTrust");
const { startServerPairing, cancelServerPairing } =
  await import("./serverPairing");

const modeOf = (name: string) =>
  fs.statSync(path.join(home.dir, name)).mode & 0o777;

describe.skipIf(process.platform === "win32")("pairing code files", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "argus-pairfiles-"));
  });

  afterEach(() => {
    stopDevTrust();
    cancelServerPairing();
    delete process.env.ARGUS_DEV_TRUST;
    fs.rmSync(home.dir, { recursive: true, force: true });
  });

  it("writes dev-pairing.json owner-only over a looser leftover", async () => {
    fs.writeFileSync(path.join(home.dir, "dev-pairing.json"), "{}");
    fs.chmodSync(path.join(home.dir, "dev-pairing.json"), 0o644);
    process.env.ARGUS_DEV_TRUST = "1";
    await startDevTrust(true);

    expect(modeOf("dev-pairing.json")).toBe(0o600);
  });

  it("writes pairing-code.txt owner-only over a looser leftover", async () => {
    fs.writeFileSync(path.join(home.dir, "pairing-code.txt"), "old");
    fs.chmodSync(path.join(home.dir, "pairing-code.txt"), 0o644);
    await startServerPairing({ publishCode: () => undefined });

    expect(modeOf("pairing-code.txt")).toBe(0o600);
    expect(
      fs.readFileSync(path.join(home.dir, "pairing-code.txt"), "utf8"),
    ).toBe("CODE\n");
  });
});
