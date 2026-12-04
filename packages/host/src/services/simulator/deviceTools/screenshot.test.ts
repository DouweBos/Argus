import { beforeEach, describe, expect, it, vi } from "vitest";

const png = vi.fn<() => Promise<Buffer | null>>();
const capture = vi.fn();
vi.mock("../screenshot", () => ({ devicePng: () => png() }));
vi.mock("../../telemetry/telemetry", () => ({ capture }));

const { deviceToolScreenshot } = await import("./index");

describe("deviceToolScreenshot", () => {
  beforeEach(() => {
    png.mockReset();
    capture.mockReset();
  });

  it("returns the PNG as base64 and records success", async () => {
    png.mockResolvedValue(Buffer.from("png"));
    await expect(
      deviceToolScreenshot("emulator-5554", "android"),
    ).resolves.toBe(Buffer.from("png").toString("base64"));
    expect(capture).toHaveBeenCalledWith("device_tool_used", {
      action: "screenshot",
      platform: "android",
      success: true,
    });
  });

  it("fails cleanly when no screenshot could be taken", async () => {
    png.mockResolvedValue(null);
    await expect(deviceToolScreenshot("emulator-5554", "android")).rejects.toBe(
      "Couldn't take a screenshot of the device.",
    );
    expect(capture).toHaveBeenCalledWith("device_tool_used", {
      action: "screenshot",
      platform: "android",
      success: false,
    });
  });

  it("refuses devices without an id", async () => {
    await expect(deviceToolScreenshot("", "ios")).rejects.toBe(
      "No device selected.",
    );
    expect(png).not.toHaveBeenCalled();
  });
});
