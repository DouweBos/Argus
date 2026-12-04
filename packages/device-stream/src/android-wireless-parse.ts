/** Validation and adb output parsing for wireless debugging; no I/O. */

/** A phone advertising wireless debugging on the local network. */
export interface AndroidWirelessService {
  /** mDNS instance name, e.g. `adb-R58M12345AB-AbCdEf`. */
  name: string;
  /** `pairing` while the phone shows its pairing code, `connect` once it can be connected. */
  kind: "connect" | "pairing";
  /** `host:port` to hand to pair or connect. */
  address: string;
}

export interface AndroidWirelessDiscovery {
  /** False when adb's mDNS daemon is unavailable; the user types addresses instead. */
  available: boolean;
  services: AndroidWirelessService[];
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const IPV4 =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const HOSTNAME =
  /^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const MDNS_CONNECT_SERIAL = /^adb-[A-Za-z0-9-]+\._adb-tls-connect\._tcp\.?$/;

/** Trims and checks a `host:port` (IPv4 or hostname, port 1–65535); throws a user-facing string. */
export function parseWirelessAddress(input: string): string {
  const address = input.trim();
  const match = /^([^:\s]+):(\d{1,5})$/.exec(address);
  if (!match) {
    throw "Enter the address as IP:port, like 192.168.1.23:37099.";
  }
  const [, host, portText] = match;
  if (
    !IPV4.test(host) &&
    (!HOSTNAME.test(host) || /^\d+(\.\d+)*$/.test(host))
  ) {
    throw `"${host}" isn't a valid IP address.`;
  }
  const port = Number(portText);
  if (port < 1 || port > 65_535) {
    throw `Port ${portText} is out of range.`;
  }

  return `${host}:${port}`;
}

/** The 6-digit code Wireless debugging shows under "Pair device with pairing code". */
export function parsePairingCode(input: string): string {
  const code = input.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) {
    throw "The pairing code is the 6 digits shown on the phone.";
  }

  return code;
}

/** Whether a serial is a device adb reaches over the network (`ip:port` or an mDNS name). */
export function isWirelessSerial(serial: string): boolean {
  if (serial.startsWith("emulator-") || serial.startsWith("localhost:")) {
    return false;
  }
  if (MDNS_CONNECT_SERIAL.test(serial)) {
    return true;
  }
  try {
    parseWirelessAddress(serial);

    return true;
  } catch {
    return false;
  }
}

export function parseWirelessSerial(input: string): string {
  const serial = input.trim();
  if (MDNS_CONNECT_SERIAL.test(serial)) {
    return serial;
  }
  if (!isWirelessSerial(serial)) {
    throw "Only phones connected over Wi-Fi can be disconnected.";
  }

  return parseWirelessAddress(serial);
}

// ---------------------------------------------------------------------------
// Output parsing (adb exits 0 on most failures, so the text decides)
// ---------------------------------------------------------------------------

function firstLine(output: string): string {
  return (
    output
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? ""
  );
}

function stripErrorPrefix(line: string): string {
  return line.replace(/^(error|failed|ERROR):\s*/i, "").trim();
}

/** `adb pair` output → nothing on success, a clean message on failure. */
export function parsePairOutput(output: string): void {
  if (/Successfully paired to/i.test(output)) {
    return;
  }
  if (/wrong password|connection was dropped/i.test(output)) {
    throw "The phone rejected the pairing code. Check the code, or tap Pair device with pairing code again for a new one.";
  }
  if (
    /unable to start pairing client|connection refused|no route to host|timed out/i.test(
      output,
    )
  ) {
    throw "Couldn't reach the phone. Check that it's on the same Wi-Fi and that the pairing dialog is still open.";
  }
  const line = firstLine(output);
  throw line ? `Pairing failed: ${stripErrorPrefix(line)}` : "Pairing failed.";
}

/** `adb connect` output → the connected serial, or a clean message. */
export function parseConnectOutput(output: string, address: string): string {
  const line = firstLine(output);
  const ok = /^(already )?connected to (\S+)/i.exec(line);
  if (ok) {
    return ok[2];
  }
  if (/failed to authenticate/i.test(output)) {
    throw "The phone isn't paired with this computer yet. Pair it with a pairing code first.";
  }
  if (/connection refused/i.test(output)) {
    throw `Nothing is listening on ${address}. Check the IP address and port under Wireless debugging; the port changes each time it's turned on.`;
  }
  if (
    /no route to host|timed out|network is unreachable|host is down/i.test(
      output,
    )
  ) {
    throw `Couldn't reach ${address}. Check that the phone is on the same Wi-Fi.`;
  }
  throw line
    ? `Couldn't connect: ${stripErrorPrefix(line)}`
    : `Couldn't connect to ${address}.`;
}

/** `adb disconnect` output → nothing on success, a clean message on failure. */
export function parseDisconnectOutput(output: string): void {
  const line = firstLine(output);
  if (/^disconnected\b/i.test(line)) {
    return;
  }
  if (/no such device/i.test(output)) {
    throw "That phone is already disconnected.";
  }
  throw line
    ? `Couldn't disconnect: ${stripErrorPrefix(line)}`
    : "Couldn't disconnect.";
}

/** `adb mdns check` output → whether discovery works. */
export function parseMdnsCheck(output: string): boolean {
  return /mdns daemon version/i.test(output) && !/unavailable/i.test(output);
}

function serviceKind(type: string): AndroidWirelessService["kind"] | null {
  if (type.startsWith("_adb-tls-pairing._tcp")) {
    return "pairing";
  }
  if (type.startsWith("_adb-tls-connect._tcp")) {
    return "connect";
  }

  return null;
}

/** `adb mdns services` output → the phones advertising wireless debugging. */
export function parseMdnsServices(output: string): AndroidWirelessService[] {
  const out: AndroidWirelessService[] = [];
  const seen = new Set<string>();
  for (const raw of output.split("\n")) {
    const parts = raw.trim().split(/\s+/);
    if (parts.length < 3) {
      continue;
    }
    const [name, type, address] = parts;
    const kind = serviceKind(type);
    if (!kind) {
      continue;
    }
    let normalized: string;
    try {
      normalized = parseWirelessAddress(address);
    } catch {
      continue;
    }
    const key = `${kind}|${name}|${normalized}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ name, kind, address: normalized });
  }

  return out;
}
