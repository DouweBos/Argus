import type { PairedDevice } from "@argus/account/deviceStore";
import { generateKeypair, NoiseHandshake } from "@argus/gateway/noise";
import type { GrantScope } from "@argus/remote-protocol";
import net from "node:net";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("../../state", () => ({
  appState: {
    agents: new Map(),
    agentPendingPermissions: new Map(),
    sessions: new Map([["s1", { id: "s1", repo_root: "/r" }]]),
  },
}));

const { DeviceConnection } = await import("./gateway");
const { allowTunnelPort } = await import("@argus/gateway/tunnel/allowedPorts");
const { TAG_TUNNEL, TUNNEL_DATA, decodeTunnel, encodeTunnel } =
  await import("@argus/gateway/tunnel/protocol");

const enc = new TextEncoder();
const dec = new TextDecoder();

const baseDevice: PairedDevice = {
  device_id: "dev-1",
  label: "Phone",
  dev_static_pub: "",
  capabilities: ["monitor", "control"],
  created_at: 0,
  last_seen: null,
};

function tagged(tag: number, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + body.length);
  out[0] = tag;
  out.set(body, 1);

  return out;
}

function connect(caps: PairedDevice["capabilities"], scope?: GrantScope) {
  const client = generateKeypair();
  const host = generateKeypair();
  const ci = new NoiseHandshake({
    role: "initiator",
    staticKey: client,
    remoteStatic: host.pub,
  });
  const ri = new NoiseHandshake({ role: "responder", staticKey: host });
  ri.readMessage(ci.writeMessage(new Uint8Array(0)));
  ci.readMessage(ri.writeMessage(new Uint8Array(0)));
  const cs = ci.session();

  const replies: { id?: string; ok?: unknown; error?: { code: string } }[] = [];
  const tunnelBytes: string[] = [];
  const conn = new DeviceConnection(
    { ...baseDevice, capabilities: caps },
    ri.session(),
    (bytes) => {
      const plain = cs.decrypt(bytes);
      if (plain[0] === TAG_TUNNEL) {
        const msg = decodeTunnel(plain.subarray(1));
        if (msg?.type === TUNNEL_DATA) {
          tunnelBytes.push(dec.decode(msg.payload));
        }
      } else {
        replies.push(JSON.parse(dec.decode(plain.subarray(1))));
      }
    },
    scope,
  );

  let seq = 0;
  const request = async (method: string, params: Record<string, unknown>) => {
    const env = { seq: seq++, type: "req", id: String(seq), method, params };
    await conn.onFrame(cs.encrypt(tagged(0, enc.encode(JSON.stringify(env)))));

    return replies.find((r) => r.id === env.id);
  };
  const sendTunnel = async (tunnelId: number, text: string) => {
    await conn.onFrame(
      cs.encrypt(
        tagged(
          TAG_TUNNEL,
          encodeTunnel(TUNNEL_DATA, tunnelId, enc.encode(text)),
        ),
      ),
    );
  };

  return { conn, request, sendTunnel, tunnelBytes };
}

describe("embedder-allowed tunnel ports", () => {
  let server: net.Server;
  let port: number;
  let undo: (() => void) | undefined;

  beforeAll(async () => {
    server = net.createServer((s) => s.on("data", (d) => s.write(`echo:${d}`)));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as net.AddressInfo).port;
  });
  afterEach(() => {
    undo?.();
    undo = undefined;
  });
  afterAll(() => server.close());

  it("refuses a control device a port nobody allowed", async () => {
    const { request } = connect(["monitor", "control"]);
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port,
    });
    expect(res?.error?.code).toBe("capability_denied");
  });

  it("forwards a control device to an allowed port, both ways", async () => {
    undo = allowTunnelPort(port);
    const { conn, request, sendTunnel, tunnelBytes } = connect([
      "monitor",
      "control",
    ]);
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port,
    });
    expect(res?.error).toBeUndefined();
    await sendTunnel(1, "hi");
    await vi.waitFor(() => expect(tunnelBytes.join("")).toBe("echo:hi"));
    expect(
      (await request("tunnel.close", { tunnel_id: 1 }))?.error,
    ).toBeUndefined();
    conn.dispose();
  });

  it("still refuses other ports to that device", async () => {
    undo = allowTunnelPort(port);
    const { request } = connect(["monitor", "control"]);
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port: port + 1,
    });
    expect(res?.error?.code).toBe("capability_denied");
  });

  it("refuses a monitor-only device", async () => {
    undo = allowTunnelPort(port);
    const { request } = connect(["monitor"]);
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port,
    });
    expect(res?.error?.code).toBe("capability_denied");
  });

  it("refuses a scoped grant", async () => {
    undo = allowTunnelPort(port);
    const { request } = connect(["monitor", "control"], {
      agent_ids: ["ag1"],
      device_keys: ["udid-1"],
    });
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port,
    });
    expect(res?.error?.code).toBe("capability_denied");
  });

  it("closes the port again when the embedder undoes it", async () => {
    allowTunnelPort(port)();
    const { request } = connect(["monitor", "control"]);
    const res = await request("tunnel.open", {
      tunnel_id: 1,
      session_id: "s1",
      port,
    });
    expect(res?.error?.code).toBe("capability_denied");
  });
});
