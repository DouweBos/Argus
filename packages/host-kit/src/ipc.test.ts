import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ipcPath, isIpcListening, isNamedPipe, removeStaleSocket } from "./ipc";

describe("ipcPath", () => {
  it("is a socket file in the home on POSIX", () => {
    expect(ipcPath("/Users/a/.argus", "host", "darwin")).toBe(
      "/Users/a/.argus/host.sock",
    );
    expect(ipcPath("/home/a/.argus", "agentd", "linux")).toBe(
      "/home/a/.argus/agentd.sock",
    );
  });

  it("is a named pipe keyed by sha256 of the home on Windows", () => {
    const home = "C:\\Users\\a\\.argus";
    const key = createHash("sha256").update(home, "utf8").digest("hex");
    const pipe = ipcPath(home, "host", "win32");
    expect(pipe).toBe(`\\\\.\\pipe\\argus-${key.slice(0, 16)}-host`);
    expect(isNamedPipe(pipe)).toBe(true);
    expect(ipcPath("C:\\Users\\b\\.argus", "host", "win32")).not.toBe(pipe);
  });
});

describe("isNamedPipe", () => {
  it("tells pipes from paths", () => {
    expect(isNamedPipe("\\\\.\\pipe\\argus-x-host")).toBe(true);
    expect(isNamedPipe("\\\\?\\pipe\\x")).toBe(true);
    expect(isNamedPipe("/tmp/x.sock")).toBe(false);
    expect(isNamedPipe("C:\\Users\\a\\host.sock")).toBe(false);
  });
});

describe.skipIf(process.platform === "win32")("socket files", () => {
  it("removes a stale socket and probes a live one", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ipc-"));
    const sock = path.join(dir, "t.sock");
    fs.writeFileSync(sock, "");
    removeStaleSocket(sock);
    expect(fs.existsSync(sock)).toBe(false);
    await expect(isIpcListening(sock)).resolves.toBe(false);
    const server = net.createServer();
    await new Promise<void>((r) => server.listen(sock, r));
    await expect(isIpcListening(sock)).resolves.toBe(true);
    await new Promise<void>((r) => server.close(() => r()));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
