import { describe, expect, it } from "vitest";
import { decideInputBlocked, parseEtime, parseProcessTable } from "./deviceHub";

const UDID = "5F19CFEF-D7BA-4D13-AB56-854461603AE0";
const NOW = 1_800_000_000_000;

describe("parseEtime", () => {
  it("reads every ps elapsed-time shape", () => {
    expect(parseEtime("00:07")).toBe(7);
    expect(parseEtime("12:34")).toBe(754);
    expect(parseEtime("01:00:00")).toBe(3600);
    expect(parseEtime("2-03:04:05")).toBe(2 * 86400 + 3 * 3600 + 4 * 60 + 5);
  });

  it("rejects anything else", () => {
    expect(parseEtime("")).toBeNull();
    expect(parseEtime("soon")).toBeNull();
  });
});

describe("parseProcessTable", () => {
  it("finds DeviceHub and each simulator's boot time", () => {
    const table = [
      "   10:00 /Applications/Xcode.app/Contents/Applications/DeviceHub.app/Contents/MacOS/DeviceHub",
      `   01:00:00 launchd_sim /Users/me/Library/Developer/CoreSimulator/Devices/${UDID}/data/var/run/launchd_bootstrap.plist`,
      "   00:05 /bin/zsh",
    ].join("\n");

    const sample = parseProcessTable(table, NOW);

    expect(sample.deviceHubRunning).toBe(true);
    expect(sample.deviceHubStartedAt).toBe(NOW - 600 * 1000);
    expect(sample.bootedAt.get(UDID)).toBe(NOW - 3600 * 1000);
    expect(sample.bootedAt.size).toBe(1);
  });

  it("doesn't mistake its trampoline or a grep for DeviceHub", () => {
    const table = [
      "   00:01 /Applications/Xcode.app/Contents/Applications/DeviceHub.app/Contents/MacOS/DevicesTrampoline",
      "   00:01 grep DeviceHub",
    ].join("\n");

    expect(parseProcessTable(table, NOW).deviceHubRunning).toBe(false);
  });
});

describe("decideInputBlocked", () => {
  const booted = NOW - 600_000;

  it("is clear when DeviceHub never ran, or the simulator isn't booted", () => {
    expect(
      decideInputBlocked({ bootedAt: booted, deviceHubStartedAt: null }),
    ).toBeNull();
    expect(
      decideInputBlocked({ bootedAt: null, deviceHubStartedAt: NOW }),
    ).toBeNull();
  });

  it("blocks a simulator that was already running when DeviceHub started", () => {
    expect(
      decideInputBlocked({
        bootedAt: booted,
        deviceHubStartedAt: booted + 30_000,
      }),
    ).toBe("device_hub");
  });

  it("clears once the simulator boots again after DeviceHub started, even with it still open", () => {
    expect(
      decideInputBlocked({
        bootedAt: booted,
        deviceHubStartedAt: booted - 30_000,
      }),
    ).toBeNull();
  });

  it("allows for ps reporting whole seconds", () => {
    expect(
      decideInputBlocked({
        bootedAt: booted,
        deviceHubStartedAt: booted + 500,
      }),
    ).toBeNull();
  });
});
