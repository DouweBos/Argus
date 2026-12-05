/**
 * Boot smoke test for the built host (`dist-host`): start `argus-host` on a
 * throwaway ARGUS_HOME, attach over the local UI channel (a named pipe on
 * Windows, a Unix socket elsewhere) the way the desktop apps do, open a
 * terminal in a scratch repo and see `git --version` come back.
 *
 *   pnpm build:host && tsx scripts/smoke-host.ts
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { killTree } from "@argus/host-kit/killTree";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS ?? 90_000);

type Envelope = Record<string, unknown>;

function log(line: string): void {
  process.stdout.write(`[smoke-host] ${line}\n`);
}

/** u32 big-endian length, then a tag byte (0x00 JSON) and the payload. */
function encode(env: Envelope): Buffer {
  const json = Buffer.from(JSON.stringify(env));
  const header = Buffer.alloc(5);
  header.writeUInt32BE(json.length + 1, 0);
  header[4] = 0x00;

  return Buffer.concat([header, json]);
}

function decoder(onEnvelope: (env: Envelope) => void) {
  let pending = Buffer.alloc(0);

  return (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
      const length = pending.readUInt32BE(0);
      if (pending.length < 4 + length) {
        return;
      }
      const frame = pending.subarray(4, 4 + length);
      pending = pending.subarray(4 + length);
      if (frame[0] === 0x00) {
        onEnvelope(JSON.parse(frame.subarray(1).toString("utf8")));
      }
    }
  };
}

async function connect(socketPath: string, deadline: number) {
  for (;;) {
    try {
      const socket = await new Promise<net.Socket>((resolve, reject) => {
        const s = net.createConnection(socketPath);
        s.once("connect", () => resolve(s));
        s.once("error", reject);
      });

      return socket;
    } catch (err) {
      if (Date.now() > deadline) {
        throw new Error(`host never listened on ${socketPath}: ${String(err)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

function client(socket: net.Socket) {
  const waiting = new Map<string, (env: Envelope) => void>();
  socket.on(
    "data",
    decoder((env) => {
      if (env.type === "res" && typeof env.id === "string") {
        waiting.get(env.id)?.(env);
        waiting.delete(env.id);
      }
    }),
  );
  let seq = 0;

  return async (method: string, params: unknown = {}): Promise<unknown> => {
    const id = `smoke-${seq}`;
    const res = await new Promise<Envelope>((resolve) => {
      waiting.set(id, resolve);
      socket.write(encode({ type: "req", seq: seq++, id, method, params }));
    });
    if (res.error) {
      throw new Error(`${method}: ${JSON.stringify(res.error)}`);
    }

    return res.ok;
  };
}

/** Retry `step` until it stops throwing or the deadline passes. */
async function until<T>(
  deadline: number,
  what: string,
  step: () => Promise<T | null>,
): Promise<T> {
  let last: unknown = null;
  for (;;) {
    try {
      const value = await step();
      if (value !== null) {
        return value;
      }
    } catch (err) {
      last = err;
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${what}: ${String(last)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function main(): Promise<void> {
  const deadline = Date.now() + TIMEOUT_MS;
  const scratch = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "argus-smoke-")),
  );
  const home = path.join(scratch, "home");
  const repo = path.join(scratch, "repo");
  fs.mkdirSync(home);
  fs.mkdirSync(repo);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, stdio: "ignore" });
  git("init", "-b", "main");
  git(
    "-c",
    "user.name=Argus Smoke",
    "-c",
    "user.email=smoke@example.invalid",
    "commit",
    "--allow-empty",
    "-m",
    "init",
  );

  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\argus-smoke-${process.pid}`
      : path.join(home, "host.sock");
  const host = spawn(
    process.execPath,
    [path.join(ROOT, "dist-host/argus-host.js"), "--ui-socket", socketPath],
    {
      env: {
        ...process.env,
        ARGUS_HOME: home,
        ARGUS_REMOTE_PORT: String(40000 + (process.pid % 20000)),
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      // Its own process group, so killTree can end what it started.
      detached: process.platform !== "win32",
    },
  );
  let output = "";
  let finished = false;
  let lastScreen = "";
  host.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  host.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const exited = new Promise<number | null>((resolve) =>
    host.once("exit", resolve),
  );
  exited.then((code) => {
    if (code !== null && !finished) {
      process.stderr.write(output);
      process.stderr.write(`[smoke-host] host exited early (${code})\n`);
      process.exit(1);
    }
  }, undefined);
  try {
    const socket = await connect(socketPath, deadline);
    const call = client(socket);
    log(`attached on ${socketPath}`);

    await call("add_repo_root", { path: repo });
    const session = (await call("create_project_root_session", {
      repoRoot: repo,
    })) as { id: string };
    const terminal = await until(deadline, "a terminal", async () =>
      String(await call("create_terminal", { sessionId: session.id })),
    );
    await call("start_terminal", { sessionId: terminal, cols: 80, rows: 24 });
    await call("terminal_write", {
      sessionId: terminal,
      // Base64, like every client's keystrokes.
      data: Buffer.from("git --version\r").toString("base64"),
    });
    const seen = await until(deadline, "git --version", async () => {
      const scrollback = (await call("terminal_scrollback", {
        sessionId: terminal,
      })) as { data: string };
      const text = Buffer.from(scrollback.data, "base64").toString("utf8");

      lastScreen = text;

      return /git version \d/.test(text) ? text : null;
    });
    log(`terminal ran: ${/git version [^\r\n]*/.exec(seen)?.[0]}`);
    await call("destroy_terminal", { sessionId: terminal });
    socket.destroy();
    log("ok");
  } catch (err) {
    process.stderr.write(output);
    process.stderr.write(`[smoke-host] terminal output:\n${lastScreen}\n`);
    throw err;
  } finally {
    finished = true;
    // The whole tree: on Windows the terminal's shell outlives the host and keeps the folder locked.
    if (host.pid !== undefined) {
      killTree(host.pid, "SIGTERM");
    }
    await Promise.race([
      exited,
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10 });
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    process.stderr.write(`[smoke-host] ${String(err)}\n`);
    process.exit(1);
  },
);
