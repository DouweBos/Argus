import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let home: string;

vi.mock("../../../lib/argusHome", () => ({ argusHomeDir: () => home }));
vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
const captured: unknown[] = [];
vi.mock("../../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => captured.push({ name, props }),
}));

const { chooseDistribution, parseRegistry, registryPlatform } =
  await import("./schema");
const { archiveKind } = await import("./install");
const { resetRegistryCache } = await import("./fetch");
const { resetRegistryMarks } = await import("./icon");
const {
  addRegistryAgent,
  listRegistry,
  registryJobSettled,
  removeRegistryAgent,
  setRegistryDeps,
  updateRegistryAgent,
} = await import("./service");
const { getRunnerById, runnerIcon } = await import("../registry");

const PLATFORM = registryPlatform()!;
const REGISTRY_URL =
  "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";

/** A tar.gz holding `bin/agent`, a shell script that prints its version. */
function makeArchive(dir: string, version: string): Buffer {
  const src = fs.mkdtempSync(path.join(dir, "src-"));
  fs.mkdirSync(path.join(src, "bin"));
  fs.writeFileSync(
    path.join(src, "bin", "agent"),
    `#!/bin/sh\necho ${version}\n`,
    { mode: 0o755 },
  );
  const out = path.join(dir, `agent-${version}.tar.gz`);
  execFileSync("tar", ["-czf", out, "-C", src, "bin"]);

  return fs.readFileSync(out);
}

const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");

function binaryAgent(
  id: string,
  version: string,
  archive: string,
  sha256: string | null,
) {
  return {
    id,
    name: id.toUpperCase(),
    version,
    description: "A test agent",
    repository: "https://github.com/example/agent",
    authors: ["Example"],
    license: "MIT",
    distribution: {
      binary: {
        [PLATFORM]: {
          archive,
          cmd: "./bin/agent",
          args: ["acp"],
          env: { AGENT_ACP: "1" },
          ...(sha256 ? { sha256 } : {}),
        },
      },
    },
  };
}

describe("registryPlatform", () => {
  it("names each desktop platform the way the registry keys binaries", () => {
    expect(registryPlatform("darwin", "arm64")).toBe("darwin-aarch64");
    expect(registryPlatform("linux", "x64")).toBe("linux-x86_64");
    expect(registryPlatform("win32", "x64")).toBe("windows-x86_64");
    expect(registryPlatform("freebsd", "x64")).toBeNull();
  });
});

describe("acp registry", { timeout: 30_000 }, () => {
  let files: Map<string, Buffer>;
  let registry: { version: string; agents: unknown[] };
  let hasCommand: boolean;

  const fetcher = (async (input: Request | URL | string) => {
    const url = String(input);
    if (url === REGISTRY_URL) {
      return new Response(JSON.stringify(registry));
    }
    const body = files.get(url);

    return body
      ? new Response(new Uint8Array(body))
      : new Response("missing", { status: 404 });
  }) as typeof fetch;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-registry-"));
    files = new Map();
    registry = { version: "1.0.0", agents: [] };
    hasCommand = true;
    captured.length = 0;
    resetRegistryCache();
    resetRegistryMarks();
    setRegistryDeps({ fetcher, hasCommand: async () => hasCommand });
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("parses leniently and drops agents it can't use", () => {
    const agents = parseRegistry({
      agents: [
        binaryAgent("ok", "1.0.0", "https://x.test/a.tar.gz", null),
        {
          id: "../evil",
          version: "1",
          distribution: { npx: { package: "x" } },
        },
        { id: "noversion", distribution: { npx: { package: "x" } } },
        { id: "nodist", version: "1", distribution: {} },
        {
          id: "flag",
          version: "1",
          distribution: { npx: { package: "--eval" } },
        },
        {
          id: "bad-sum",
          version: "1",
          distribution: {
            binary: {
              [PLATFORM]: {
                archive: "https://x.test/a",
                cmd: "a",
                sha256: "md5:abc",
              },
            },
          },
        },
        {
          id: "plain-http",
          version: "1",
          distribution: {
            binary: { [PLATFORM]: { archive: "http://x.test/a", cmd: "a" } },
          },
        },
      ],
    });

    expect(agents.map((a) => a.id)).toEqual(["ok"]);
    expect(agents[0]!.binary[PLATFORM]!.sha256).toBeNull();
    expect(() => parseRegistry({ nope: 1 })).toThrow();
  });

  it("prefers a checksummed binary, then npx, then an unverified binary", () => {
    const [agent] = parseRegistry({
      agents: [
        {
          ...binaryAgent("a", "1", "https://x.test/a.tar.gz", null),
          distribution: {
            binary: binaryAgent("a", "1", "https://x.test/a.tar.gz", null)
              .distribution.binary,
            npx: { package: "a@1", args: ["--acp"] },
          },
        },
      ],
    });
    expect(chooseDistribution(agent!)?.kind).toBe("npx");
    agent!.binary[PLATFORM]!.sha256 = "a".repeat(64);
    expect(chooseDistribution(agent!)?.kind).toBe("binary");
    agent!.npx = null;
    agent!.binary[PLATFORM]!.sha256 = null;
    expect(chooseDistribution(agent!)?.kind).toBe("binary");
    expect(chooseDistribution(agent!, "plan9-mips")).toBeNull();
  });

  it("detects archives by content", () => {
    expect(archiveKind(Buffer.from([0x1f, 0x8b, 0, 0]))).toBe("tar");
    expect(archiveKind(Buffer.from("BZh91AY"))).toBe("tar");
    expect(archiveKind(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe("zip");
    expect(archiveKind(Buffer.from("\xcf\xfa\xed\xfe", "latin1"))).toBe("raw");
  });

  it("marks agents a built-in runner covers and refuses to add them", async () => {
    registry.agents = [
      {
        id: "gemini",
        name: "Gemini CLI",
        version: "1",
        distribution: { npx: { package: "@google/gemini-cli@1" } },
      },
    ];
    const { agents } = await listRegistry();

    expect(agents[0]!.builtInRunnerId).toBe("gemini");
    await expect(addRegistryAgent("gemini")).rejects.toMatch(/built in/);
  });

  // The fixture agent is a shell script, which Windows cannot exec.
  it.skipIf(process.platform === "win32")(
    "installs a checksummed binary and registers it as a runner",
    async () => {
      const archive = makeArchive(home, "1.0.0");
      files.set("https://x.test/a-1.tar.gz", archive);
      registry.agents = [
        binaryAgent(
          "tester",
          "1.0.0",
          "https://x.test/a-1.tar.gz",
          sha(archive),
        ),
      ];

      const started = await addRegistryAgent("tester");
      expect(started.status).toBe("installing");
      await registryJobSettled("tester");

      const [entry] = (await listRegistry()).agents;
      expect(entry).toMatchObject({
        status: "idle",
        unverified: false,
        installed: {
          version: "1.0.0",
          runnerId: "registry:tester",
          distribution: "binary",
        },
      });
      const bin = path.join(home, "tools", "tester", "1.0.0", "bin", "agent");
      expect(execFileSync(bin).toString().trim()).toBe("1.0.0");
      expect(getRunnerById("registry:tester")?.displayName).toBe("TESTER");
      // No icon in the registry: the clients' generic glyph.
      expect(runnerIcon(getRunnerById("registry:tester")!)).toBeNull();
      await expect(
        getRunnerById("registry:tester")!.preflight(),
      ).resolves.toMatchObject({ ok: true });
      expect(captured).toContainEqual({
        name: "runner_registry_acted",
        props: { action: "add", success: true, distribution: "binary" },
      });
    },
  );

  it("refuses a download whose checksum doesn't match", async () => {
    files.set("https://x.test/a-1.tar.gz", makeArchive(home, "1.0.0"));
    registry.agents = [
      binaryAgent(
        "tester",
        "1.0.0",
        "https://x.test/a-1.tar.gz",
        "0".repeat(64),
      ),
    ];

    await addRegistryAgent("tester");
    await registryJobSettled("tester");

    const [entry] = (await listRegistry()).agents;
    expect(entry!.status).toBe("failed");
    expect(entry!.error).toMatch(/checksum/);
    expect(entry!.installed).toBeNull();
    expect(fs.readdirSync(path.join(home, "tools", "tester"))).toEqual([]);
    expect(getRunnerById("registry:tester")).toBeNull();
    expect(captured).toContainEqual({
      name: "runner_registry_acted",
      props: { action: "add", success: false, distribution: "binary" },
    });
  });

  it("installs a binary with no checksum as unverified", async () => {
    files.set("https://x.test/a-1.tar.gz", makeArchive(home, "1.0.0"));
    registry.agents = [
      binaryAgent("tester", "1.0.0", "https://x.test/a-1.tar.gz", null),
    ];

    expect((await listRegistry()).agents[0]!.unverified).toBe(true);
    await addRegistryAgent("tester");
    await registryJobSettled("tester");

    const [entry] = (await listRegistry()).agents;
    expect(entry!.installed).not.toBeNull();
    expect(entry!.unverified).toBe(true);
    const stored = JSON.parse(
      fs.readFileSync(path.join(home, "registry-runners.json"), "utf8"),
    );
    expect(stored.agents[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.agents[0].verified).toBe(false);
  });

  it("updates to a newer version, then removes it", async () => {
    const v1 = makeArchive(home, "1.0.0");
    const v2 = makeArchive(home, "2.0.0");
    files.set("https://x.test/a-1.tar.gz", v1);
    files.set("https://x.test/a-2.tar.gz", v2);
    registry.agents = [
      binaryAgent("tester", "1.0.0", "https://x.test/a-1.tar.gz", sha(v1)),
    ];
    await addRegistryAgent("tester");
    await registryJobSettled("tester");

    registry.agents = [
      binaryAgent("tester", "2.0.0", "https://x.test/a-2.tar.gz", sha(v2)),
    ];
    const { agents } = await listRegistry({ refresh: true });
    expect(agents[0]!.updateAvailable).toBe(true);

    await updateRegistryAgent("tester");
    await registryJobSettled("tester");
    const after = (await listRegistry()).agents[0]!;
    expect(after.installed?.version).toBe("2.0.0");
    expect(after.updateAvailable).toBe(false);
    expect(fs.readdirSync(path.join(home, "tools", "tester"))).toEqual([
      "2.0.0",
    ]);

    const removed = await removeRegistryAgent("tester");
    expect(removed?.installed).toBeNull();
    expect(fs.existsSync(path.join(home, "tools", "tester"))).toBe(false);
    expect(getRunnerById("registry:tester")).toBeNull();
  });

  it("adds an npx agent without downloading, and needs npx on PATH", async () => {
    registry.agents = [
      {
        id: "pi-acp",
        name: "Pi",
        version: "0.0.35",
        license: "MIT",
        distribution: {
          npx: { package: "pi-acp@0.0.35", args: ["--acp"], env: { PI: "1" } },
        },
      },
    ];
    hasCommand = false;
    await expect(addRegistryAgent("pi-acp")).rejects.toMatch(/npx/);

    hasCommand = true;
    const added = await addRegistryAgent("pi-acp");
    await registryJobSettled("pi-acp");
    expect(added.distribution).toBe("npx");
    const stored = JSON.parse(
      fs.readFileSync(path.join(home, "registry-runners.json"), "utf8"),
    );
    expect(stored.agents[0]).toMatchObject({
      command: "npx",
      args: ["-y", "pi-acp@0.0.35", "--acp"],
      env: { PI: "1" },
    });
    expect(getRunnerById("registry:pi-acp")).not.toBeNull();
  });

  it("serves the cached list when the registry can't be reached", async () => {
    registry.agents = [
      binaryAgent("tester", "1.0.0", "https://x.test/a.tar.gz", null),
    ];
    await listRegistry();
    resetRegistryCache();
    setRegistryDeps({
      fetcher: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });

    const listing = await listRegistry({ refresh: true });
    expect(listing.offline).toBe(true);
    expect(listing.agents.map((a) => a.id)).toEqual(["tester"]);
  });

  it("keeps the agent's own icon as its runner mark", async () => {
    const archive = makeArchive(home, "1.0.0");
    files.set("https://x.test/a-1.tar.gz", archive);
    files.set(
      "https://x.test/icon.svg",
      Buffer.from(
        '<svg viewBox="0 0 16 16"><path d="M0 0h16v16H0z" fill="currentColor"/></svg>',
      ),
    );
    files.set(
      "https://x.test/bad.svg",
      Buffer.from('<svg viewBox="0 0 16 16"><script>x()</script></svg>'),
    );
    registry.agents = [
      {
        ...binaryAgent(
          "iconic",
          "1.0.0",
          "https://x.test/a-1.tar.gz",
          sha(archive),
        ),
        icon: "https://x.test/icon.svg",
      },
      {
        ...binaryAgent(
          "sneaky",
          "1.0.0",
          "https://x.test/a-1.tar.gz",
          sha(archive),
        ),
        icon: "https://x.test/bad.svg",
      },
    ];

    await addRegistryAgent("iconic");
    await registryJobSettled("iconic");
    await addRegistryAgent("sneaky");
    await registryJobSettled("sneaky");

    expect(runnerIcon(getRunnerById("registry:iconic")!)).toMatchObject({
      width: 16,
      paths: [{ d: "M0 0h16v16H0z" }],
    });
    expect(runnerIcon(getRunnerById("registry:sneaky")!)).toBeNull();
  });

  it("lists each agent with its mark, a built-in with the vendored one", async () => {
    files.set(
      "https://x.test/icon.svg",
      Buffer.from(
        '<svg viewBox="0 0 16 16"><path d="M0 0h16v16H0z" fill="currentColor"/></svg>',
      ),
    );
    registry.agents = [
      {
        ...binaryAgent("iconic", "1", "https://x.test/a.tar.gz", null),
        icon: "https://x.test/icon.svg",
      },
      {
        ...binaryAgent("plain", "1", "https://x.test/a.tar.gz", null),
        icon: "https://x.test/missing.svg",
      },
      {
        id: "gemini",
        name: "Gemini CLI",
        version: "1",
        icon: "https://x.test/icon.svg",
        distribution: { npx: { package: "@google/gemini-cli@1" } },
      },
    ];
    const { agents } = await listRegistry();
    const mark = (id: string) => agents.find((a) => a.id === id)!.mark;

    expect(mark("iconic")?.paths[0]?.d).toBe("M0 0h16v16H0z");
    expect(mark("plain")).toBeNull();
    expect(mark("gemini")?.paths[0]?.d).not.toBe("M0 0h16v16H0z");
    expect(mark("gemini")).not.toBeNull();
  });
});
