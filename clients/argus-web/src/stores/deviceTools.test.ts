// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useConnectionStore } from "./connection";
import { useDeviceToolsStore } from "./deviceTools";

const STATE = {
  supported: ["appearance", "location", "screen_reader"],
  permissions: [],
  appearance: "light",
  text_size: null,
  increase_contrast: null,
  reduce_motion: null,
  foreground_app: null,
  wifi: null,
  mobile_data: null,
  screen_reader: false,
};

function fakeTransport(handlers: Record<string, (p: unknown) => unknown>) {
  const request = vi.fn(async (method: string, params: unknown) => {
    const handler = handlers[method];
    if (!handler) {
      throw Object.assign(new Error(`no ${method}`), { code: "not_found" });
    }

    return handler(params);
  });
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return request;
}

beforeEach(() => useDeviceToolsStore.getState().close());

describe("device tools", () => {
  it("loads the device's state when the panel opens", async () => {
    const request = fakeTransport({
      "devices.tool_state": () => ({ state: STATE }),
    });

    await useDeviceToolsStore.getState().open("sim-1", "ios");

    expect(request).toHaveBeenCalledWith("devices.tool_state", {
      device_id: "sim-1",
      platform: "ios",
    });
    expect(useDeviceToolsStore.getState()).toMatchObject({
      state: STATE,
      loading: false,
      error: null,
    });
  });

  it("takes the host's new state and says what a stateless action did", async () => {
    const request = fakeTransport({
      "devices.tool_state": () => ({ state: STATE }),
      "devices.tool": () => ({ state: { ...STATE, screen_reader: true } }),
    });
    await useDeviceToolsStore.getState().open("sim-1", "ios");

    const ok = await useDeviceToolsStore
      .getState()
      .run({ action: "location", latitude: 52.37, longitude: 4.9 });

    expect(ok).toBe(true);
    expect(request).toHaveBeenLastCalledWith("devices.tool", {
      device_id: "sim-1",
      platform: "ios",
      tool: { action: "location", latitude: 52.37, longitude: 4.9 },
    });
    expect(useDeviceToolsStore.getState()).toMatchObject({
      running: null,
      notice: "Location set",
      state: { screen_reader: true },
    });
  });

  it("shows the host's refusal, as on a remote device", async () => {
    fakeTransport({
      "devices.tool_state": () => {
        throw Object.assign(new Error("Device Tools need a local device."), {
          code: "invalid",
        });
      },
    });

    await useDeviceToolsStore.getState().open("remote:1", "ios");

    expect(useDeviceToolsStore.getState()).toMatchObject({
      state: null,
      loading: false,
      error: "Device Tools need a local device.",
    });
  });

  it("keeps a screenshot as an image URL", async () => {
    fakeTransport({
      "devices.tool_state": () => ({ state: STATE }),
      "devices.screenshot": () => ({ png: "iVBORw0K" }),
    });
    await useDeviceToolsStore.getState().open("sim-1", "ios");

    await useDeviceToolsStore.getState().takeScreenshot();

    expect(useDeviceToolsStore.getState().screenshot).toBe(
      "data:image/png;base64,iVBORw0K",
    );
  });
});
