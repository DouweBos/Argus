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
  const booted = NOW - 60_000;
  const quiet = {
    deviceHubRunning: false,
    bootedAt: booted,
    lastSeenRunningAt: null,
    prefsWrittenAt: null,
  };

  it("is clear when DeviceHub never ran", () => {
    expect(decideInputBlocked(quiet)).toBeNull();
  });

  it("is blocked while DeviceHub runs, even right after a restart", () => {
    expect(
      decideInputBlocked({ ...quiet, deviceHubRunning: true, bootedAt: NOW }),
    ).toBe("device_hub");
  });

  it("stays blocked after DeviceHub quits, until the simulator boots again", () => {
    const ranAfterBoot = { ...quiet, lastSeenRunningAt: booted + 30_000 };
    expect(decideInputBlocked(ranAfterBoot)).toBe("device_hub");
    expect(decideInputBlocked({ ...ranAfterBoot, bootedAt: NOW })).toBeNull();
  });

  it("counts a run Argus only saw through DeviceHub's preferences", () => {
    expect(
      decideInputBlocked({ ...quiet, prefsWrittenAt: booted + 30_000 }),
    ).toBe("device_hub");
    expect(
      decideInputBlocked({ ...quiet, prefsWrittenAt: booted - 30_000 }),
    ).toBeNull();
  });

  it("forgives a quit within ps's one-second precision of the boot", () => {
    expect(
      decideInputBlocked({ ...quiet, prefsWrittenAt: booted + 500 }),
    ).toBeNull();
  });

  it("says nothing about a simulator that isn't booted", () => {
    expect(
      decideInputBlocked({ ...quiet, deviceHubRunning: true, bootedAt: null }),
    ).toBeNull();
  });
});
