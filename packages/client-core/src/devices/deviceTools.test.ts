import { describe, expect, it } from "vitest";
import { deviceToolNotice, parseDeviceLocation } from "./deviceTools";

describe("parseDeviceLocation", () => {
  it("takes comma or space separated pairs", () => {
    expect(parseDeviceLocation("52.37, 4.90")).toEqual({
      latitude: 52.37,
      longitude: 4.9,
    });
    expect(parseDeviceLocation(" -33.9  151.2 ")).toEqual({
      latitude: -33.9,
      longitude: 151.2,
    });
  });

  it("refuses out of range, partial and junk input", () => {
    expect(parseDeviceLocation("91, 0")).toBeNull();
    expect(parseDeviceLocation("0, 181")).toBeNull();
    expect(parseDeviceLocation("52.37")).toBeNull();
    expect(parseDeviceLocation("north, south")).toBeNull();
    expect(parseDeviceLocation("")).toBeNull();
  });
});

describe("deviceToolNotice", () => {
  it("names actions without visible state", () => {
    expect(deviceToolNotice({ action: "push", payload: "Hi" })).toBe(
      "Notification sent",
    );
    expect(
      deviceToolNotice({
        action: "permission",
        permission: "camera",
        change: "revoke",
      }),
    ).toBe("Permission revoked");
    expect(
      deviceToolNotice({ action: "appearance", appearance: "dark" }),
    ).toBeNull();
  });
});
