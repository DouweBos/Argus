// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceState } from "../lib/protocol";
import { DeviceScreen } from "./DeviceScreen";

const setDeviceOrientation = vi.fn().mockResolvedValue(undefined);
const setDeviceFold = vi.fn().mockResolvedValue(undefined);
const loadDeviceState = vi.fn().mockResolvedValue(undefined);
const deviceButton = vi.fn().mockResolvedValue(undefined);
const claimDevice = vi.fn().mockResolvedValue(undefined);
const releaseDevice = vi.fn();
const restartDevice = vi.fn().mockResolvedValue(undefined);

let claimByDevice: Record<
  string,
  { connection_id: string; label: string } | null
> = {};
let claimConnectionId: string | null = null;

let deviceState: RemoteDeviceState = {
  device_id: "sim-1",
  fold: null,
  orientation: "portrait",
  display: { width: 390, height: 844, rotation: 0, screen_id: 0 },
  input_blocked: null,
};

vi.mock("@argus/remote-client", () => ({
  H264CanvasDecoder: class {
    static supported = true;
    attachCanvas() {}
    configure() {}
    decode() {}
    close() {}
  },
}));

/** One state object behind every store the screen reads. */
const fakeStore = () => ({
  connection: "ready",
  hasControl: () => true,
  watchDevice: vi.fn().mockResolvedValue(1),
  unwatchDevice: vi.fn().mockResolvedValue(undefined),
  registerMediaSink: () => () => {},
  deviceTouch: vi.fn(),
  deviceButton,
  deviceKeyboard: vi.fn(),
  claimByDevice,
  claimConnectionId,
  loadClaim: vi.fn().mockResolvedValue(undefined),
  claimDevice,
  releaseDevice,
  loadDeviceState,
  setDeviceOrientation,
  setDeviceFold,
  restartDevice,
  deviceStateById: { "sim-1": deviceState },
});

vi.mock("../stores/connection", () => ({
  useConnectionStore: (select: (s: unknown) => unknown) => select(fakeStore()),
}));
vi.mock("../stores/devices", () => ({
  useDevicesStore: (select: (s: unknown) => unknown) => select(fakeStore()),
}));
const openTools = vi.fn().mockResolvedValue(undefined);
vi.mock("../stores/deviceTools", () => ({
  canCopyImage: () => false,
  copyImage: vi.fn(),
  useDeviceToolsStore: () => ({
    deviceId: "sim-1",
    platform: "ios",
    state: null,
    loading: true,
    running: null,
    error: null,
    notice: null,
    screenshot: null,
    capturing: false,
    open: openTools,
    close: vi.fn(),
    run: vi.fn(),
    press: vi.fn(),
    takeScreenshot: vi.fn(),
  }),
}));
const stopEasSession = vi.fn().mockResolvedValue(undefined);
vi.mock("../stores/deviceHosts", () => ({
  useDeviceHostsStore: (select: (s: unknown) => unknown) =>
    select({ stopEasSession }),
}));

beforeEach(() => {
  deviceButton.mockClear();
  setDeviceOrientation.mockClear();
  setDeviceFold.mockClear();
  claimDevice.mockClear();
  releaseDevice.mockClear();
  claimByDevice = {};
  claimConnectionId = null;
});

afterEach(cleanup);

function renderScreen() {
  return render(<DeviceScreen deviceId="sim-1" platform="ios" isTv={false} />);
}

describe("the device screen's pose controls", () => {
  beforeEach(() => {
    deviceState = {
      device_id: "sim-1",
      fold: null,
      orientation: "portrait",
      display: { width: 390, height: 844, rotation: 0, screen_id: 0 },
      input_blocked: null,
    };
  });

  it("rotates a quarter turn from wherever the device is now", () => {
    deviceState = { ...deviceState, orientation: "landscapeLeft" };
    renderScreen();

    fireEvent.click(screen.getByLabelText("Rotate device"));

    expect(setDeviceOrientation).toHaveBeenCalledWith(
      "sim-1",
      "ios",
      "portraitUpsideDown",
    );
  });

  it("offers no hinge on a device that has none", () => {
    renderScreen();

    expect(screen.queryByLabelText("Fold device")).toBeNull();
  });

  it("shuts an open foldable", () => {
    deviceState = { ...deviceState, fold: { angle: 180, pose: "open" } };
    renderScreen();

    fireEvent.click(screen.getByLabelText("Fold device"));

    expect(setDeviceFold).toHaveBeenCalledWith("sim-1", "ios", "closed");
  });

  it("presents the stream at the device's own rotation", () => {
    deviceState = {
      ...deviceState,
      orientation: "landscapeLeft",
      display: { width: 390, height: 844, rotation: 90, screen_id: 0 },
    };
    const { container } = renderScreen();

    expect(container.querySelector("canvas")?.dataset.rotation).toBe("90");
  });
});

describe("a simulator DeviceHub holds", () => {
  it("says why taps die and restarts it on request", () => {
    deviceState = { ...deviceState, input_blocked: "device_hub" };
    renderScreen();

    expect(
      screen.getByText(/DeviceHub is holding this simulator/),
    ).toBeTruthy();
    fireEvent.click(screen.getByText("Restart simulator"));

    expect(restartDevice).toHaveBeenCalledWith("sim-1", "ios");
  });

  it("stays quiet when nothing holds it", () => {
    deviceState = { ...deviceState, input_blocked: null };
    renderScreen();

    expect(screen.queryByText("Restart simulator")).toBeNull();
  });
});

describe("a TV device", () => {
  it("presses Select from the centre of the pad", () => {
    render(<DeviceScreen deviceId="sim-1" platform="ios" isTv />);

    fireEvent.pointerDown(screen.getByLabelText("Select"));

    expect(deviceButton).toHaveBeenCalledWith("sim-1", "ios", "select");
  });

  it("presses Right from the pad's right arrow", () => {
    render(<DeviceScreen deviceId="sim-1" platform="ios" isTv />);

    fireEvent.pointerDown(screen.getByLabelText("Right"));

    expect(deviceButton).toHaveBeenCalledWith("sim-1", "ios", "right");
  });

  it("goes Home from the remote, with no second button row", () => {
    const { container } = render(
      <DeviceScreen deviceId="sim-1" platform="ios" isTv />,
    );

    fireEvent.pointerDown(screen.getByLabelText("Home"));

    expect(deviceButton).toHaveBeenCalledWith("sim-1", "ios", "home");
    expect(container.querySelector(".aw-device-buttons")).toBeNull();
  });

  it("gives Android TV a Back button instead of Menu", () => {
    render(<DeviceScreen deviceId="tv-1" platform="android" isTv />);

    fireEvent.pointerDown(screen.getByLabelText("Back"));

    expect(deviceButton).toHaveBeenCalledWith("tv-1", "android", "back");
    expect(screen.queryByLabelText("Menu")).toBeNull();
  });
});

describe("the device claim bar", () => {
  it("offers control of a device nobody is driving", () => {
    renderScreen();

    expect(screen.getByText("Nobody is driving")).toBeTruthy();

    fireEvent.click(screen.getByText("Take control"));

    // Nothing to steal, so no forced takeover.
    expect(claimDevice).toHaveBeenCalledWith("sim-1", false);
  });

  it("hands a held device back rather than sitting on it until it idles out", () => {
    claimConnectionId = "conn-1";
    claimByDevice = { "sim-1": { connection_id: "conn-1", label: "Ana" } };
    renderScreen();

    expect(screen.getByText("You're driving")).toBeTruthy();

    fireEvent.click(screen.getByText("Hand back"));

    expect(releaseDevice).toHaveBeenCalledWith("sim-1");
  });

  it("names the driver and takes over explicitly when it is someone else", () => {
    claimConnectionId = "conn-1";
    claimByDevice = { "sim-1": { connection_id: "conn-2", label: "Ana" } };
    renderScreen();

    expect(screen.getByText("Ana is driving")).toBeTruthy();

    // One takeover, on the picture: the bar only names the driver.
    fireEvent.click(screen.getByText("Take control"));

    expect(claimDevice).toHaveBeenCalledWith("sim-1", true);
  });
});

describe("an EAS Simulator device", () => {
  it("ends its session after asking, instead of rotating", async () => {
    render(<DeviceScreen deviceId="eas:eh1:1" platform="ios" isTv={false} />);

    expect(screen.queryByLabelText("Rotate device")).toBeNull();
    fireEvent.click(screen.getByLabelText("End session"));
    expect(stopEasSession).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "End session" }),
    );
    await vi.waitFor(() =>
      expect(stopEasSession).toHaveBeenCalledWith("eas:eh1:1"),
    );
  });

  it("offers no end on any other device", () => {
    renderScreen();

    expect(screen.queryByLabelText("End session")).toBeNull();
  });
});

describe("device tools", () => {
  it("opens beside the screen and loads the device's tools", () => {
    renderScreen();

    expect(
      screen.queryByRole("complementary", { name: "Device Tools" }),
    ).toBeNull();
    fireEvent.click(screen.getByLabelText("Device tools"));

    expect(
      screen.getByRole("complementary", { name: "Device Tools" }),
    ).toBeTruthy();
    expect(openTools).toHaveBeenCalledWith("sim-1", "ios");

    fireEvent.click(screen.getByLabelText("Close Device Tools"));
    expect(
      screen.queryByRole("complementary", { name: "Device Tools" }),
    ).toBeNull();
  });

  it("offers none on a TV or an EAS device", () => {
    render(<DeviceScreen deviceId="tv-1" platform="ios" isTv />);
    expect(screen.queryByLabelText("Device tools")).toBeNull();
    cleanup();

    render(<DeviceScreen deviceId="eas:eh1:1" platform="ios" isTv={false} />);
    expect(screen.queryByLabelText("Device tools")).toBeNull();
  });
});
