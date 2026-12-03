import type {
  DeviceSession,
  DeviceSource,
  DeviceSourceProvider,
  VideoSink,
} from "@argus/device-stream/deviceSource";
import { NO_CAPS } from "@argus/device-stream/deviceSource";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDeviceSourceProvider } from "./deviceSources";
import {
  forceStopSimulatorCapture,
  isSimulatorCapturing,
  restartSimulator,
  startSimulatorCapture,
  stopSimulatorCapture,
} from "./ios";

const captured = vi.hoisted(() => [] as unknown[]);
const blocked = vi.hoisted(() => ({ value: null as "device_hub" | null }));

vi.mock("../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => captured.push([name, props]),
}));
vi.mock("./deviceHub", () => ({
  simulatorInputBlocked: () => Promise.resolve(blocked.value),
}));

const ID = "lab:dev";

function fakeLab() {
  const calls: string[] = [];
  const sinks: VideoSink[] = [];
  let sessions = 0;
  const session = (): DeviceSession => {
    const n = ++sessions;
    let alive = true;

    return {
      start: () => {
        calls.push(`start${String(n)}`);

        return Promise.resolve(n);
      },
      isAlive: () => alive,
      video: {
        open: (sink) => {
          sinks.push(sink);

          return { close: () => {} };
        },
      },
      adaptiveVideo: null,
      input: {
        touch: () => Promise.resolve(),
        button: () => Promise.resolve(),
        key: () => Promise.resolve(),
      },
      displayInfo: () => Promise.resolve(null),
      refreshDisplay: () => Promise.resolve(),
      stop: () => {
        alive = false;
        calls.push(`stop${String(n)}`);
      },
    };
  };
  const device = { udid: ID, name: "Lab", runtime: "iOS 27.0", booted: true };
  const source: DeviceSource = {
    id: "lab",
    list: () => Promise.resolve([device]),
    find: () => Promise.resolve(device),
    open: () => {
      calls.push("boot");

      return Promise.resolve();
    },
    close: () => {
      calls.push("shutdown");

      return Promise.resolve();
    },
    erase: () => Promise.resolve(),
    delete: () => Promise.resolve(),
    session,
    capabilities: () => NO_CAPS,
    unsupported: () => "no",
  };
  const provider: DeviceSourceProvider = {
    sourceIdOf: (id) => (id.startsWith("lab:") ? "lab" : null),
    resolve: () => source,
    listable: () => [source],
    onGone: () => () => {},
  };

  return { calls, sinks, provider };
}

describe("restartSimulator", () => {
  let lab: ReturnType<typeof fakeLab>;
  let unregister: () => void;

  beforeEach(() => {
    lab = fakeLab();
    unregister = registerDeviceSourceProvider(lab.provider);
    captured.length = 0;
    blocked.value = null;
  });

  afterEach(() => {
    forceStopSimulatorCapture(ID);
    unregister();
  });

  it("shuts down, boots and resumes the capture for every viewer", async () => {
    await startSimulatorCapture(ID);
    await startSimulatorCapture(ID);
    lab.calls.length = 0;

    await restartSimulator(ID);

    expect(lab.calls).toEqual(["stop1", "shutdown", "boot", "start2"]);
    expect(lab.sinks).toHaveLength(2);
    // Both viewers still hold it: one release leaves it running.
    stopSimulatorCapture(ID);
    expect(isSimulatorCapturing(ID)).toBe(true);
  });

  it("lets a viewer arriving mid-restart join it instead of booting", async () => {
    await startSimulatorCapture(ID);
    lab.calls.length = 0;

    const restart = restartSimulator(ID);
    const joined = startSimulatorCapture(ID);
    await restart;

    await expect(joined).resolves.toBe(2);
    expect(lab.calls).toEqual(["stop1", "shutdown", "boot", "start2"]);
  });

  it("just reboots a simulator nobody is watching", async () => {
    await restartSimulator(ID);

    expect(lab.calls).toEqual(["shutdown", "boot"]);
    expect(isSimulatorCapturing(ID)).toBe(false);
  });

  it("reports a restart DeviceHub survived because it is still open", async () => {
    blocked.value = "device_hub";
    await startSimulatorCapture(ID);

    const state = await restartSimulator(ID);

    expect(state.inputBlocked).toBe("device_hub");
    expect(captured).toContainEqual([
      "simulator_input_blocked",
      { action: "restarted", still_blocked: true },
    ]);
  });

  it("sends nothing for a restart nothing was blocking", async () => {
    await restartSimulator(ID);

    expect(captured).toEqual([]);
  });
});
