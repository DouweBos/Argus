import * as net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  AdbProxy,
  classifyRequest,
  qualifyDeviceList,
  takeRequest,
} from "./adbProxy";
import { parseAdbDevices } from "./android-list";
import { parseAndroidTools } from "./android-machine";

const qualify = (s: string) => `rh0000abcd~${s}`;

function frame(s: string): Buffer {
  return Buffer.from(s.length.toString(16).padStart(4, "0") + s);
}

describe("adb proxy parsing", () => {
  it("takes one framed request and keeps the rest", () => {
    const taken = takeRequest(
      Buffer.concat([frame("host:version"), Buffer.from("xy")]),
    );
    expect(taken?.request).toBe("host:version");
    expect(taken?.rest.toString()).toBe("xy");
    expect(takeRequest(Buffer.from("000chost:"))).toBeNull();
  });

  it("qualifies the serial on each device line", () => {
    expect(
      qualifyDeviceList(
        "emulator-5554\tdevice\n192.168.1.5:5555 device model:Pixel\n",
        qualify,
      ),
    ).toBe(
      "rh0000abcd~emulator-5554\tdevice\nrh0000abcd~192.168.1.5:5555 device model:Pixel\n",
    );
  });

  it("classifies the requests it acts on", () => {
    expect(classifyRequest("host:version")).toEqual({ kind: "version" });
    expect(classifyRequest("host:kill")).toEqual({ kind: "kill" });
    expect(classifyRequest("host:devices-l")).toEqual({
      kind: "devices",
      track: false,
    });
    expect(classifyRequest("host:track-devices")).toEqual({
      kind: "devices",
      track: true,
    });
    expect(
      classifyRequest("host-serial:emulator-5554:forward:tcp:3763;tcp:3763"),
    ).toEqual({ kind: "forward", port: 3763 });
    expect(
      classifyRequest(
        "host-serial:1.2.3.4:5555:forward:norebind:tcp:9;localabstract:x",
      ),
    ).toEqual({ kind: "forward", port: 9 });
    expect(
      classifyRequest("host-serial:emulator-5554:killforward:tcp:3763"),
    ).toEqual({
      kind: "killforward",
      port: 3763,
    });
    expect(classifyRequest("host:killforward-all")).toEqual({
      kind: "killforward",
      port: null,
    });
    expect(classifyRequest("host:transport:emulator-5554")).toEqual({
      kind: "pass",
    });
  });

  it("finds adb and the emulator, or says the SDK is missing", () => {
    expect(
      parseAndroidTools("/sdk/platform-tools/adb\n/sdk/emulator/emulator\n"),
    ).toEqual({
      adb: "/sdk/platform-tools/adb",
      emulator: "/sdk/emulator/emulator",
    });
    expect(parseAndroidTools("/usr/bin/adb\n-\n")).toEqual({
      adb: "/usr/bin/adb",
      emulator: null,
    });
    expect(() => parseAndroidTools("-\n-\n")).toThrow(/no adb/);
  });
});

describe("adbProxy", () => {
  const closers: (() => void)[] = [];
  afterEach(() => {
    closers.splice(0).forEach((c) => c());
  });

  /** A fake remote adb server that records requests and answers a few. */
  async function fakeServer(): Promise<{ port: number; requests: string[] }> {
    const requests: string[] = [];
    const server = net.createServer((c) => {
      let buf = Buffer.alloc(0);
      c.on("data", (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk]);
        const taken = takeRequest(buf);
        if (!taken) {
          return;
        }
        buf = taken.rest;
        requests.push(taken.request);
        if (taken.request === "host:devices") {
          c.end(
            Buffer.concat([
              Buffer.from("OKAY"),
              frame("emulator-5554\tdevice\n"),
            ]),
          );
        } else {
          c.end(Buffer.from("OKAYOKAY"));
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    closers.push(() => server.close());

    return { port: (server.address() as net.AddressInfo).port, requests };
  }

  async function ask(port: number, request: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const c = net.connect(port, "127.0.0.1", () => c.write(frame(request)));
      const out: Buffer[] = [];
      c.on("data", (d: Buffer) => out.push(d));
      c.on("close", () => resolve(Buffer.concat(out).toString()));
      c.on("error", reject);
    });
  }

  async function start(remotePort: number) {
    const proxy = new AdbProxy({
      hostId: "rh0000abcd",
      qualify,
      connect: (port) =>
        net.connect(port === 5037 ? remotePort : port, "127.0.0.1"),
    });
    const port = await proxy.start();
    closers.push(() => proxy.stop());

    return port;
  }

  it("answers version and kill itself", async () => {
    const remote = await fakeServer();
    const port = await start(remote.port);
    await expect(ask(port, "host:version")).resolves.toBe("OKAY00040029");
    await expect(ask(port, "host:kill")).resolves.toBe("OKAY");
    expect(remote.requests).toEqual([]);
  });

  it("qualifies listed serials and unqualifies requests", async () => {
    const remote = await fakeServer();
    const port = await start(remote.port);
    const listed = await ask(port, "host:devices");
    expect(listed).toBe(
      `OKAY${frame("rh0000abcd~emulator-5554\tdevice\n").toString()}`,
    );
    await expect(
      ask(port, "host:transport:rh0000abcd~emulator-5554"),
    ).resolves.toBe("OKAYOKAY");
    expect(remote.requests).toEqual([
      "host:devices",
      "host:transport:emulator-5554",
    ]);
  });

  it("mirrors a forward on this machine's port", async () => {
    const remote = await fakeServer();
    // What the device's forward is: a server on the remote side's port.
    const target = net.createServer((c) => c.end("hello"));
    await new Promise<void>((r) => target.listen(0, "127.0.0.1", r));
    closers.push(() => target.close());
    const targetPort = (target.address() as net.AddressInfo).port;
    // Same port on both "machines" here, so the remote side is a different one.
    const forwarded = await new Promise<number>((resolve) => {
      const probe = net.createServer();
      probe.listen(0, "127.0.0.1", () => {
        const p = (probe.address() as net.AddressInfo).port;
        probe.close(() => resolve(p));
      });
    });
    const remotePorts = new Map([
      [5037, remote.port],
      [forwarded, targetPort],
    ]);
    const proxy = new AdbProxy({
      hostId: "rh0000abcd",
      qualify,
      connect: (p) => net.connect(remotePorts.get(p) ?? p, "127.0.0.1"),
    });
    const port = await proxy.start();
    closers.push(() => proxy.stop());
    await ask(
      port,
      `host-serial:rh0000abcd~emulator-5554:forward:tcp:${String(forwarded)};tcp:3763`,
    );
    const got = await new Promise<string>((resolve, reject) => {
      const c = net.connect(forwarded, "127.0.0.1");
      const out: Buffer[] = [];
      c.on("data", (d: Buffer) => out.push(d));
      c.on("close", () => resolve(Buffer.concat(out).toString()));
      c.on("error", reject);
    });
    expect(got).toBe("hello");
  });
});

describe("parseAdbDevices", () => {
  it("reads serials, state, model and the connection", () => {
    const devices = parseAdbDevices(
      "List of devices attached\nemulator-5554 device product:x model:sdk_gphone64 transport_id:1\n" +
        "192.168.1.5:5555 offline\n",
    );
    expect(devices).toMatchObject([
      {
        serial: "emulator-5554",
        name: "sdk gphone64",
        online: true,
        type: "emulator",
      },
      {
        serial: "192.168.1.5:5555",
        online: false,
        type: "physical",
        wireless: true,
      },
    ]);
  });
});
