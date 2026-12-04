/**
 * Booting and shutting devices down over the wire: control-tier, quick to
 * answer, and careful with a device an agent is using.
 */

import type { GatewayContext } from "./capabilities";
import type { PairedDevice } from "@argus/account/deviceStore";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../../state", () => ({
  appState: {
    agents: new Map(),
    agentPendingPermissions: new Map(),
    agentQueues: new Map(),
    sessions: new Map(),
    simulatorReservations: new Map(),
  },
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("../simulator/ios", () => ({
  isSimulatorCapturing: vi.fn(() => false),
  bootSimulator: vi.fn(async () => {}),
  listAllSimulators: vi.fn(async () => [
    { udid: "udid-on", name: "iPhone 17", runtime: "iOS 26.0", booted: true },
    { udid: "udid-off", name: "iPad", runtime: "iOS 26.0", booted: false },
  ]),
}));
vi.mock("@argus/device-stream", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  bootAndroidEmulator: vi.fn(async () => "emulator-5554"),
  listAndroidDevices: vi.fn(async () => [
    {
      serial: "avd:Pixel_9",
      avdName: "Pixel_9",
      name: "Pixel 9",
      online: false,
      type: "emulator",
      isTv: false,
    },
  ]),
}));
vi.mock("../conductor/devices", () => ({ stopDevice: vi.fn(async () => {}) }));

const { dispatch } = await import("./capabilities");
const { appState } = await import("../../state");
const { bootSimulator } = vi.mocked(await import("../simulator/ios"));
const { bootAndroidEmulator } = vi.mocked(await import("@argus/device-stream"));
const { stopDevice } = vi.mocked(await import("../conductor/devices"));
const { capture } = vi.mocked(await import("../telemetry/telemetry"));

function makeCtx(capabilities: PairedDevice["capabilities"]): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities,
      created_at: 0,
      last_seen: null,
    },
    connectionId: "conn-1",
    outstandingPermissions: new Set(),
  };
}

describe("device power over the gateway", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appState.simulatorReservations.clear();
  });

  describe("devices.list", () => {
    it("lists only running devices unless asked for the rest", async () => {
      const res = (await dispatch(
        "devices.list",
        {},
        makeCtx(["monitor"]),
      )) as {
        devices: { id: string }[];
      };
      expect(res.devices.map((d) => d.id)).toEqual(["udid-on"]);
    });

    it("adds shut-down simulators and AVDs, and who holds them", async () => {
      appState.simulatorReservations.set("r", {
        agentId: "a1",
        udid: "udid-on",
        deviceName: "X-1",
        repoRoot: "/r",
      });
      const res = (await dispatch(
        "devices.list",
        { include_shutdown: true },
        makeCtx(["monitor"]),
      )) as { devices: Record<string, unknown>[] };

      expect(res.devices).toEqual([
        expect.objectContaining({
          id: "udid-on",
          booted: true,
          held_by_agent: true,
        }),
        expect.objectContaining({ id: "udid-off", booted: false }),
        expect.objectContaining({
          id: "avd:Pixel_9",
          platform: "android",
          booted: false,
          avd_name: "Pixel_9",
        }),
      ]);
      expect(res.devices[1]).not.toHaveProperty("held_by_agent");
    });
  });

  describe("devices.boot", () => {
    it("is control-tier", async () => {
      await expect(
        dispatch(
          "devices.boot",
          { device_id: "udid-off", platform: "ios" },
          makeCtx(["monitor"]),
        ),
      ).rejects.toThrow(/capability/i);
      expect(bootSimulator).not.toHaveBeenCalled();
    });

    it("boots a simulator, or an emulator by its AVD", async () => {
      await dispatch(
        "devices.boot",
        { device_id: "udid-off", platform: "ios" },
        makeCtx(["control"]),
      );
      expect(bootSimulator).toHaveBeenCalledWith("udid-off");

      await dispatch(
        "devices.boot",
        { device_id: "avd:Pixel_9", platform: "android" },
        makeCtx(["control"]),
      );
      expect(bootAndroidEmulator).toHaveBeenCalledWith("Pixel_9");
      expect(capture).toHaveBeenCalledWith("remote_device_power", {
        action: "boot",
        platform: "android",
        success: true,
      });
    });

    it("answers while a slow boot carries on, listing it as booting", async () => {
      let finish: (e?: unknown) => void = () => {};
      bootSimulator.mockImplementationOnce(
        () =>
          new Promise<void>((resolve, reject) => {
            finish = (e) => (e ? reject(e) : resolve());
          }),
      );
      vi.useFakeTimers();
      const pending = dispatch(
        "devices.boot",
        { device_id: "udid-off", platform: "ios" },
        makeCtx(["control"]),
      );
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(pending).resolves.toEqual({ accepted: true });
      vi.useRealTimers();

      const list = async () =>
        (
          (await dispatch(
            "devices.list",
            { include_shutdown: true },
            makeCtx(["monitor"]),
          )) as { devices: Record<string, unknown>[] }
        ).devices.find((d) => d.id === "udid-off");
      await expect(list()).resolves.toMatchObject({ booting: true });

      finish("Unable to boot: runtime missing");
      await Promise.resolve();
      await Promise.resolve();
      const after = await list();
      expect(after).not.toHaveProperty("booting");
      expect(after).toMatchObject({
        boot_error: "Unable to boot: runtime missing",
      });
    });

    it("fails the request when the boot fails at once", async () => {
      bootSimulator.mockRejectedValueOnce("No device source for nope.");
      await expect(
        dispatch(
          "devices.boot",
          { device_id: "nope", platform: "ios" },
          makeCtx(["control"]),
        ),
      ).rejects.toThrow("No device source for nope.");
    });

    it("leaves EAS devices to their own session flow", async () => {
      await expect(
        dispatch(
          "devices.boot",
          { device_id: "eas:host:1", platform: "ios" },
          makeCtx(["control"]),
        ),
      ).rejects.toThrow(/EAS/);
      expect(bootSimulator).not.toHaveBeenCalled();
    });
  });

  describe("devices.shutdown", () => {
    it("is control-tier", async () => {
      await expect(
        dispatch(
          "devices.shutdown",
          { device_id: "udid-on", platform: "ios" },
          makeCtx(["monitor"]),
        ),
      ).rejects.toThrow(/capability/i);
      expect(stopDevice).not.toHaveBeenCalled();
    });

    it("shuts a free device down", async () => {
      await dispatch(
        "devices.shutdown",
        { device_id: "emulator-5554", platform: "android" },
        makeCtx(["control"]),
      );
      expect(stopDevice).toHaveBeenCalledWith("android", "emulator-5554");
    });

    it("needs force for a device an agent is using", async () => {
      appState.simulatorReservations.set("r", {
        agentId: "a1",
        udid: "udid-on",
        deviceName: "X-1",
        repoRoot: "/r",
      });
      await expect(
        dispatch(
          "devices.shutdown",
          { device_id: "udid-on", platform: "ios" },
          makeCtx(["control"]),
        ),
      ).rejects.toThrow(/agent is using/);
      expect(stopDevice).not.toHaveBeenCalled();

      await dispatch(
        "devices.shutdown",
        { device_id: "udid-on", platform: "ios", force: true },
        makeCtx(["control"]),
      );
      expect(stopDevice).toHaveBeenCalledWith("ios", "udid-on");
    });
  });
});
