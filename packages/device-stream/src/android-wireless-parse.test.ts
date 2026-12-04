import { describe, expect, it } from "vitest";
import {
  isWirelessSerial,
  parseConnectOutput,
  parseDisconnectOutput,
  parseMdnsCheck,
  parseMdnsServices,
  parsePairingCode,
  parsePairOutput,
  parseWirelessAddress,
  parseWirelessSerial,
} from "./android-wireless-parse";

describe("parseWirelessAddress", () => {
  it.each([
    ["192.168.1.23:37099", "192.168.1.23:37099"],
    ["  10.0.0.5:5555 ", "10.0.0.5:5555"],
    ["pixel.local:41235", "pixel.local:41235"],
    ["127.0.0.1:05555", "127.0.0.1:5555"],
  ])("accepts %s", (input, expected) => {
    expect(parseWirelessAddress(input)).toBe(expected);
  });

  it.each([
    "",
    "192.168.1.23",
    "192.168.1.256:5555",
    "192.168.1:5555",
    "192.168.1.23:0",
    "192.168.1.23:65536",
    "192.168.1.23:5555 extra",
    "-s:5555",
    "--help",
    "host;rm -rf /:5555",
    "$(whoami):5555",
    "[::1]:5555",
    "a..b:5555",
  ])("rejects %j", (input) => {
    expect(() => parseWirelessAddress(input)).toThrow();
  });
});

describe("parsePairingCode", () => {
  it("accepts six digits, ignoring spaces", () => {
    expect(parsePairingCode("482 913")).toBe("482913");
  });

  it.each(["", "12345", "1234567", "12a456", "-12345"])(
    "rejects %j",
    (code) => {
      expect(() => parsePairingCode(code)).toThrow();
    },
  );
});

describe("isWirelessSerial", () => {
  it.each([
    ["192.168.1.23:41235", true],
    ["adb-R58M12345AB-AbCdEf._adb-tls-connect._tcp", true],
    ["adb-R58M12345AB-AbCdEf._adb-tls-connect._tcp.", true],
    ["emulator-5554", false],
    ["localhost:5555", false],
    ["R58M12345AB", false],
  ])("%s → %s", (serial, expected) => {
    expect(isWirelessSerial(serial)).toBe(expected);
  });

  it("only disconnects wireless serials", () => {
    expect(() => parseWirelessSerial("R58M12345AB")).toThrow();
    expect(parseWirelessSerial("192.168.1.23:41235")).toBe(
      "192.168.1.23:41235",
    );
  });
});

describe("parsePairOutput", () => {
  it("succeeds on a pairing", () => {
    expect(() =>
      parsePairOutput(
        "Successfully paired to 192.168.1.23:37099 [guid=adb-R58M12345AB-AbCdEf]\n",
      ),
    ).not.toThrow();
  });

  it("explains a wrong code", () => {
    expect(() =>
      parsePairOutput("Failed: Wrong password or connection was dropped.\n"),
    ).toThrow(/rejected the pairing code/);
  });

  it("explains an unreachable phone", () => {
    expect(() =>
      parsePairOutput("Failed: Unable to start pairing client.\n"),
    ).toThrow(/Couldn't reach the phone/);
  });

  it("passes anything else through without the prefix", () => {
    expect(() =>
      parsePairOutput(
        "error: protocol fault (couldn't read status message): Success\n",
      ),
    ).toThrow(
      "Pairing failed: protocol fault (couldn't read status message): Success",
    );
  });

  it("fails on empty output", () => {
    expect(() => parsePairOutput("\n")).toThrow("Pairing failed.");
  });
});

describe("parseConnectOutput", () => {
  const address = "192.168.1.23:41235";

  it("returns the serial when connected", () => {
    expect(
      parseConnectOutput("connected to 192.168.1.23:41235\n", address),
    ).toBe("192.168.1.23:41235");
  });

  it("treats already connected as success", () => {
    expect(
      parseConnectOutput("already connected to 192.168.1.23:41235\n", address),
    ).toBe("192.168.1.23:41235");
  });

  it("asks to pair when authentication fails", () => {
    expect(() =>
      parseConnectOutput(
        "failed to authenticate to 192.168.1.23:41235\n",
        address,
      ),
    ).toThrow(/isn't paired/);
  });

  it("explains a refused connection", () => {
    expect(() =>
      parseConnectOutput(
        "failed to connect to '192.168.1.23:41235': Connection refused\n",
        address,
      ),
    ).toThrow(/Nothing is listening on 192.168.1.23:41235/);
  });

  it("explains an unreachable host", () => {
    expect(() =>
      parseConnectOutput(
        "cannot connect to 192.168.1.23:41235: No route to host (65)\n",
        address,
      ),
    ).toThrow(/same Wi-Fi/);
  });

  it("passes anything else through", () => {
    expect(() =>
      parseConnectOutput("unable to connect to 192.168.1.23:41235\n", address),
    ).toThrow("Couldn't connect: unable to connect to 192.168.1.23:41235");
  });
});

describe("parseDisconnectOutput", () => {
  it("succeeds on disconnected", () => {
    expect(() =>
      parseDisconnectOutput("disconnected 192.168.1.23:41235\n"),
    ).not.toThrow();
  });

  it("explains a device that's already gone", () => {
    expect(() =>
      parseDisconnectOutput("error: no such device '192.168.1.23:41235'\n"),
    ).toThrow(/already disconnected/);
  });
});

describe("mdns", () => {
  it("reads adb mdns check", () => {
    expect(
      parseMdnsCheck("mdns daemon version [Openscreen discovery 0.0.0]\n"),
    ).toBe(true);
    expect(parseMdnsCheck("ERROR: mdns daemon unavailable\n")).toBe(false);
    expect(parseMdnsCheck("")).toBe(false);
  });

  it("lists pairing and connect services, skipping the rest", () => {
    const out = [
      "List of discovered mdns services",
      "adb-R58M12345AB-AbCdEf\t_adb-tls-connect._tcp\t192.168.1.23:41235",
      "adb-R58M12345AB-AbCdEf\t_adb-tls-pairing._tcp.\t192.168.1.23:37099",
      "adb-R58M12345AB-AbCdEf\t_adb-tls-pairing._tcp.\t192.168.1.23:37099",
      "adb-OTHER\t_adb._tcp\t192.168.1.40:5555",
      "garbage-line",
      "adb-BAD\t_adb-tls-connect._tcp\tnot-an-address",
      "",
    ].join("\n");
    expect(parseMdnsServices(out)).toEqual([
      {
        name: "adb-R58M12345AB-AbCdEf",
        kind: "connect",
        address: "192.168.1.23:41235",
      },
      {
        name: "adb-R58M12345AB-AbCdEf",
        kind: "pairing",
        address: "192.168.1.23:37099",
      },
    ]);
  });
});
