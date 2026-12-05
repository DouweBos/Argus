/**
 * Android on device hosts: the same `<hostId>~<serial>` ids iOS uses, the same
 * SSH machines, and an adb-server proxy per host for conductor, which only
 * knows how to talk to "the adb server".
 */

import {
  ADB_SERVER_VERSION,
  AdbProxy,
  androidOn,
  findAdb,
  setAndroidHostProvider,
} from "@argus/device-stream";
import { execFileCli } from "@argus/host-kit";
import { createLogger } from "@argus/host/logger";
import { capture } from "../telemetry/telemetry";
import { parseDeviceId, remoteDeviceId } from "./deviceId";
import {
  deviceHostMachine,
  onDeviceHostRemoved,
  reachableDeviceHosts,
} from "./registry";

const log = createLogger("deviceHosts:android");

/** iOS UDIDs are UUID-shaped; adb serials never are. */
const UDID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

/** A device host's Android serial (or AVD), as opposed to one of its simulators. */
export function isRemoteAndroidId(id: string): boolean {
  const { hostId, udid } = parseDeviceId(id);

  return hostId !== null && !UDID.test(udid);
}

export function registerAndroidDeviceHosts(): void {
  setAndroidHostProvider({
    resolve: (id) => {
      const { hostId, udid } = parseDeviceId(id);
      if (!hostId) {
        return null;
      }
      const { config, machine } = deviceHostMachine(hostId);

      return { hostId, label: config.label, machine, serial: udid };
    },
    listable: () =>
      reachableDeviceHosts().map(({ config, machine }) => ({
        hostId: config.id,
        label: config.label,
        machine,
      })),
    qualify: remoteDeviceId,
  });
}

const proxies = new Map<string, Promise<AdbProxy>>();

onDeviceHostRemoved((hostId) => {
  proxies
    .get(hostId)
    ?.then((p) => p.stop())
    .catch(() => {});
  proxies.delete(hostId);
});

/** This Mac's adb client version, so the proxy never trips its version check. */
let localVersion: Promise<number> | null = null;

function adbClientVersion(): Promise<number> {
  localVersion ??= findAdb()
    .then((adb) => execFileCli(adb, ["version"], { timeout: 5_000 }))
    .then(({ stdout }) => {
      const m = /version \d+\.\d+\.(\d+)/.exec(stdout);

      return m ? Number(m[1]) : ADB_SERVER_VERSION;
    })
    .catch(() => ADB_SERVER_VERSION);

  return localVersion;
}

/** Stable per host, so a conductor daemon started earlier still reaches it. */
function preferredPort(hostId: string): number {
  return 15_037 + (Number.parseInt(hostId.slice(2), 16) % 4_000);
}

async function startProxy(hostId: string): Promise<AdbProxy> {
  const { machine } = deviceHostMachine(hostId);
  // The remote adb server has to be up before the proxy can reach it.
  await androidOn(machine).adb(["start-server"], 30_000);
  const proxy = new AdbProxy({
    hostId,
    connect: (port) => machine.connect(port),
    qualify: (serial) => remoteDeviceId(hostId, serial),
    preferredPort: preferredPort(hostId),
    serverVersion: await adbClientVersion(),
  });
  const port = await proxy.start();
  log.info(`adb proxy for ${hostId} on 127.0.0.1:${String(port)}`);

  return proxy;
}

/**
 * The environment a conductor call needs to drive `deviceId`: for a device
 * host's Android device, its adb server behind a loopback proxy. Empty for
 * anything else.
 */
export async function conductorEnvFor(
  deviceId: string,
): Promise<Record<string, string>> {
  if (!isRemoteAndroidId(deviceId)) {
    return {};
  }
  const { hostId } = parseDeviceId(deviceId);
  if (!hostId) {
    return {};
  }
  let proxy = proxies.get(hostId);
  if (!proxy) {
    proxy = startProxy(hostId);
    proxies.set(hostId, proxy);
    proxy.then(
      () => capture("remote_adb_proxy_started", { success: true }),
      () => {
        proxies.delete(hostId);
        capture("remote_adb_proxy_started", { success: false });
      },
    );
  }

  return { ADB_SERVER_SOCKET: `tcp:127.0.0.1:${String((await proxy).port)}` };
}

export function stopAndroidProxies(): void {
  for (const proxy of proxies.values()) {
    proxy.then((p) => p.stop()).catch(() => {});
  }
  proxies.clear();
}
