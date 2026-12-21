import { generateKeypair } from "@argus/gateway/noise";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const directLan = vi.hoisted(() => ({ value: false }));
vi.mock("@argus/tunnel/endpoints", () => ({
  isDirectLanPeer: () => directLan.value,
}));
vi.mock("@argus/host/bus", () => ({
  addHostEventSink: () => () => {},
  emitHostEvent: () => {},
}));
vi.mock("@argus/account/deviceStore", () => ({
  findDeviceByStaticKey: async () => null,
  updateLastSeen: vi.fn(async () => {}),
}));

const { startLocalGateway, stopLocalGateway } =
  await import("./localGatewayServer");

let identity: ReturnType<typeof generateKeypair>;
let staticDir: string;

async function load(lanWebClient: boolean): Promise<Response> {
  const port = await startLocalGateway(0, identity, {
    host: "127.0.0.1",
    staticDir,
    lanWebClient: () => lanWebClient,
  });

  return fetch(`http://127.0.0.1:${port}/`);
}

describe("serving the web client to the local network", () => {
  beforeAll(() => {
    identity = generateKeypair();
    staticDir = mkdtempSync(path.join(tmpdir(), "argus-web-"));
    writeFileSync(path.join(staticDir, "index.html"), "<p>web client</p>");
  });

  afterEach(() => {
    stopLocalGateway();
    directLan.value = false;
  });

  it("serves it over a tunnel or the tailnet regardless of the setting", async () => {
    const res = await load(false);
    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toContain("web client");
  });

  it("refuses a direct local-network browser while the setting is off", async () => {
    directLan.value = true;
    const res = await load(false);
    expect(res.status).toBe(403);
    const body = await res.text();
    expect(body).not.toContain("web client</p>");
    expect(body).not.toContain("<script");
  });

  it("serves a direct local-network browser once the user opts in", async () => {
    directLan.value = true;
    const res = await load(true);
    expect(res.status).toBe(200);
  });
});

describe("a malformed request path", () => {
  beforeAll(() => {
    identity = generateKeypair();
    staticDir = mkdtempSync(path.join(tmpdir(), "argus-web-"));
    writeFileSync(path.join(staticDir, "index.html"), "<p>web client</p>");
  });

  afterEach(() => stopLocalGateway());

  it("answers 400 to a path that does not URI-decode, and keeps serving", async () => {
    const port = await startLocalGateway(0, identity, {
      host: "127.0.0.1",
      staticDir,
    });

    const bad = await fetch(`http://127.0.0.1:${port}/%`);
    expect(bad.status).toBe(400);
    const ok = await fetch(`http://127.0.0.1:${port}/`);
    expect(ok.status).toBe(200);
  });
});

describe("the served web client's headers", () => {
  beforeAll(() => {
    identity = generateKeypair();
    staticDir = mkdtempSync(path.join(tmpdir(), "argus-web-"));
    writeFileSync(path.join(staticDir, "index.html"), "<p>web client</p>");
  });

  afterEach(() => stopLocalGateway());

  it("locks the page down like the hosted origin, minus the https upgrade", async () => {
    const res = await load(true);
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/connect-src 'self' .*ws:\/\/127\.0\.0\.1:\d+/);
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("clerk");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
