/**
 * The verified account state this host acts on, and the bridge from it to the
 * gateway's trust store: an account device is materialized as a
 * `PairedDevice { source: "account" }` on its first handshake, so grants,
 * last-seen and push work unchanged, and dropped again when the log revokes it.
 */

import type { AccountRecord } from "./store";
import { warn } from "@argus/host-kit";
import { capture } from "@argus/host-kit";
import type {
  AccountGrantSetting,
  DeviceMember,
  LogState,
} from "@argus/remote-protocol";
import { verifyLog } from "@argus/remote-protocol";
import {
  capabilitiesFor,
  listDevices,
  revokeDevice,
  saveDevice,
  type PairedDevice,
} from "./deviceStore";
import { readAccountRecord, writeAccountRecord } from "./store";

let record: AccountRecord | null = null;
let state: LogState | null = null;
let logError: string | null = null;
/** Set by boot: closes a device's live gateway connection (avoids an import cycle). */
let disconnect: (deviceId: string) => void = () => undefined;

export function setDeviceDisconnector(fn: (deviceId: string) => void): void {
  disconnect = fn;
}

/** Load the stored record and re-verify its log from the pinned root. */
export async function loadTrust(): Promise<void> {
  record = await readAccountRecord();
  state = null;
  logError = null;
  if (!record?.root || record.entries.length === 0) {
    return;
  }
  const result = verifyLog(record.entries, { root: record.root });
  if (result.ok) {
    state = result.state;
  } else {
    // Our own stored log no longer verifies: stay on the last good prefix.
    logError = result.reason;
    state = result.state;
    warn(`[account] stored log rejected: ${result.reason}`);
  }
}

export function currentRecord(): AccountRecord | null {
  return record;
}

export function currentState(): LogState | null {
  return state;
}

export function currentLogError(): string | null {
  return logError;
}

export function setTrust(
  next: AccountRecord | null,
  nextState: LogState | null,
  error: string | null = null,
): void {
  record = next;
  state = nextState;
  logError = error;
}

export function isLinked(): boolean {
  return !!record?.root && !!state && !!state.members[record.host_id]?.live;
}

function liveDevice(id: string): DeviceMember | null {
  const found = state?.members[id];
  if (!found?.live || found.member.role !== "device") {
    return null;
  }

  return found.member;
}

function kindGrant(member: DeviceMember): AccountGrantSetting {
  const grants = record?.config.grants;
  if (!grants) {
    return "monitor";
  }

  // A browser gets the phone's grant: its key lives in a web origin's storage.
  return member.kind === "mac" || member.kind === "electron"
    ? grants.desktop
    : grants.ios;
}

const GRANT_RANK: Record<AccountGrantSetting, number> = {
  monitor: 0,
  control: 1,
  admin: 2,
};

function minGrant(
  a: AccountGrantSetting,
  b: AccountGrantSetting,
): AccountGrantSetting {
  return GRANT_RANK[a] <= GRANT_RANK[b] ? a : b;
}

/**
 * A device's grant, capped by whoever added it: `kind` is self-declared, so a
 * phone must not be able to add a "mac" and hand it the desktop's admin. A
 * device added by a host or by the genesis member gets its kind's grant.
 */
function grantsFor(
  memberId: string,
  seen = new Set<string>(),
): AccountGrantSetting {
  const entry = state?.members[memberId];
  if (!entry || entry.member.role !== "device" || seen.has(memberId)) {
    return "monitor";
  }
  seen.add(memberId);
  const own = kindGrant(entry.member);
  if (entry.added_by === memberId) {
    return own;
  }
  const adder = state?.members[entry.added_by];
  if (!adder) {
    return "monitor";
  }
  if (adder.member.role === "host" || adder.added_by === adder.member.id) {
    return own;
  }

  return minGrant(own, grantsFor(adder.member.id, seen));
}

function grantOf(device: PairedDevice): AccountGrantSetting {
  if (device.capabilities.includes("admin")) {
    return "admin";
  }

  return device.capabilities.includes("control") ? "control" : "monitor";
}

function capabilitiesForGrant(grant: AccountGrantSetting) {
  return capabilitiesFor({
    control: grant !== "monitor",
    admin: grant === "admin",
  });
}

/** Whether a materialized account device may still connect. */
export function accountAllowsDevice(device: PairedDevice): boolean {
  if (device.source !== "account") {
    return true;
  }
  if (!isLinked() || !record?.config.enabled) {
    return false;
  }
  const member = liveDevice(device.device_id);

  return !!member && member.noise_pub === device.dev_static_pub;
}

/**
 * The account device behind `noisePubB64`, materialized on first sight. Null
 * when this host is not linked, accounts are switched off, or no live device
 * in the verified log has that key.
 */
export async function findAccountDevice(
  noisePubB64: string,
): Promise<PairedDevice | null> {
  if (!isLinked() || !record?.config.enabled || !state) {
    return null;
  }
  const blocked = new Set(record.blocked_devices ?? []);
  const member = Object.values(state.members).find(
    (m) =>
      m.live &&
      !blocked.has(m.member.id) &&
      m.member.role === "device" &&
      m.member.noise_pub === noisePubB64 &&
      m.member.id !== record?.device?.id,
  )?.member;
  if (!member || member.role !== "device") {
    return null;
  }
  const device: PairedDevice = {
    device_id: member.id,
    label: member.name,
    dev_static_pub: member.noise_pub,
    capabilities: capabilitiesForGrant(grantsFor(member.id)),
    created_at: Date.now(),
    last_seen: null,
    source: "account",
  };
  await saveDevice(device);

  return device;
}

/**
 * Bring materialized devices in line with the log: revoked or unlinked ones
 * go (and are disconnected), rotated ones follow their new key, and grants
 * above what the device's adder could hand out are cut back.
 */
export async function reconcileDevices(
  source: "log" | "sync" = "log",
): Promise<void> {
  const devices = await listDevices();
  for (const device of devices) {
    if (device.source !== "account") {
      continue;
    }
    const member = isLinked() ? liveDevice(device.device_id) : null;
    if (!member) {
      await revokeDevice(device.device_id);
      disconnect(device.device_id);
      capture("account_member_revoked", { role: "device", source });
      continue;
    }
    const cap = grantsFor(member.id);
    const overGranted = GRANT_RANK[grantOf(device)] > GRANT_RANK[cap];
    if (member.noise_pub !== device.dev_static_pub || overGranted) {
      await saveDevice({
        ...device,
        dev_static_pub: member.noise_pub,
        capabilities: overGranted
          ? capabilitiesForGrant(cap)
          : device.capabilities,
      });
      disconnect(device.device_id);
    }
  }
}

/**
 * The console revoked an account device. A host may not write revokes for
 * others (§4.2), so this only bars it here; its other computers still trust
 * it until a device removes it from the account.
 */
export async function blockAccountDevice(deviceId: string): Promise<void> {
  if (!record) {
    return;
  }
  record.blocked_devices = [
    ...new Set([...(record.blocked_devices ?? []), deviceId]),
  ];
  await writeAccountRecord(record);
  capture("account_member_revoked", { role: "device", source: "local" });
}

/** Drop every materialized account device (on unlink). */
export async function dropAccountDevices(): Promise<void> {
  for (const device of await listDevices()) {
    if (device.source === "account") {
      await revokeDevice(device.device_id);
      disconnect(device.device_id);
    }
  }
}
