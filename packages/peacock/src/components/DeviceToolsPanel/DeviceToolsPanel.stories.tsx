import type { DeviceToolState } from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { DeviceToolsDrawer } from "./DeviceToolsDrawer";
import { DeviceToolsPanel } from "./DeviceToolsPanel";

const noop = () => {};
const ok = () => Promise.resolve(true);

const IOS: DeviceToolState = {
  supported: [
    "appearance",
    "text_size",
    "increase_contrast",
    "reduce_motion",
    "location",
    "clear_location",
    "permission",
    "terminate_app",
    "relaunch_app",
    "push",
    "open_url",
    "screen_reader",
    "color_filter",
    "invert_colors",
    "bold_text",
    "reduce_transparency",
    "button_shapes",
  ],
  permissions: [
    "camera",
    "microphone",
    "photos",
    "contacts",
    "calendar",
    "location",
    "notifications",
  ],
  appearance: "dark",
  text_size: "large",
  increase_contrast: false,
  reduce_motion: true,
  foreground_app: "dev.houwert.argus.dev",
  wifi: null,
  mobile_data: null,
  screen_reader: true,
  color_filter: "red_green",
  invert_colors: false,
  bold_text: true,
  reduce_transparency: false,
  button_shapes: false,
  layout_bounds: null,
};

const ANDROID: DeviceToolState = {
  supported: [
    "appearance",
    "text_size",
    "reduce_motion",
    "location",
    "permission",
    "terminate_app",
    "relaunch_app",
    "open_url",
    "wifi",
    "mobile_data",
    "screen_reader",
    "color_filter",
    "invert_colors",
    "bold_text",
    "layout_bounds",
  ],
  permissions: ["camera", "microphone", "contacts", "location"],
  appearance: "light",
  text_size: "default",
  increase_contrast: null,
  reduce_motion: false,
  foreground_app: null,
  wifi: true,
  mobile_data: false,
  screen_reader: false,
  color_filter: "none",
  invert_colors: false,
  bold_text: false,
  reduce_transparency: null,
  button_shapes: null,
  layout_bounds: true,
};

const meta: Meta<typeof DeviceToolsPanel> = {
  title: "Devices/DeviceToolsPanel",
  component: DeviceToolsPanel,
  args: {
    platform: "ios",
    state: IOS,
    onRun: ok,
    onPressButton: noop,
    onTakeScreenshot: noop,
    onCopyScreenshot: noop,
  },
  render: (args) => (
    <div style={{ width: 380 }}>
      <DeviceToolsPanel {...args} />
    </div>
  ),
};
export default meta;
type Story = StoryObj<typeof DeviceToolsPanel>;

/** VoiceOver and a Red/Green filter on, with an app in the foreground. */
export const IOSSimulator: Story = {};

/** Layout bounds on, the radios, and no app open. */
export const AndroidEmulator: Story = {
  args: { platform: "android", state: ANDROID },
};

export const Loading: Story = {
  args: { state: null, loading: true },
};

/** The host refuses tools on a remote device; its reason sits on top. */
export const HostError: Story = {
  args: {
    state: null,
    error: "Device Tools work on local simulators and Android devices only.",
  },
};

/** Everything is disabled while an action runs. */
export const Running: Story = {
  args: { running: "screen_reader" },
};

export const Notice: Story = {
  args: { notice: "Location set" },
};

/** Docked beside the device's screen in the web client. */
export const Drawer: Story = {
  parameters: { layout: "fullscreen" },
  render: (args) => (
    <div style={{ width: 380, height: 640 }}>
      <DeviceToolsDrawer {...args} onClose={noop} />
    </div>
  ),
};
