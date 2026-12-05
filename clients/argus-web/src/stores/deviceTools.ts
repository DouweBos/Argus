/**
 * The Device Tools panel for the device on screen: its state, the action in
 * flight and the last screenshot. Mirrors `DeviceToolsModel`.
 */

import { create } from "zustand";
import {
  describeError,
  deviceToolNotice,
  NOT_CONNECTED_MESSAGE,
  type DeviceToolAction,
  type DeviceToolRequest,
  type DeviceToolState,
} from "@argus/client-core";
import type { RemotePlatform } from "../lib/protocol";
import { request } from "../lib/request";
import { currentTransport } from "./connection";

interface DeviceToolsStore {
  deviceId: string | null;
  platform: RemotePlatform;
  state: DeviceToolState | null;
  loading: boolean;
  running: DeviceToolAction | null;
  error: string | null;
  notice: string | null;
  /** The last screenshot as a data URL, until the panel closes. */
  screenshot: string | null;
  capturing: boolean;

  /** Start over for this device and load what it reports. */
  open: (deviceId: string, platform: RemotePlatform) => Promise<void>;
  close: () => void;
  /** Resolves whether the action went through. */
  run: (tool: DeviceToolRequest) => Promise<boolean>;
  press: (button: string) => Promise<void>;
  takeScreenshot: () => Promise<void>;
}

const CLOSED = {
  deviceId: null,
  platform: "ios" as RemotePlatform,
  state: null,
  loading: false,
  running: null,
  error: null,
  notice: null,
  screenshot: null,
  capturing: false,
};

export const useDeviceToolsStore = create<DeviceToolsStore>()((set, get) => {
  /** An answer for a device the panel has since left is dropped. */
  const current = (deviceId: string) => get().deviceId === deviceId;

  return {
    ...CLOSED,

    open: async (deviceId, platform) => {
      set({ ...CLOSED, deviceId, platform, loading: true });
      const t = currentTransport();
      if (!t) {
        set({ loading: false, error: NOT_CONNECTED_MESSAGE });

        return;
      }
      try {
        const { state } = await request(t, "devices.tool_state", {
          device_id: deviceId,
          platform,
        });
        if (current(deviceId)) {
          set({ state, error: null });
        }
      } catch (err) {
        if (current(deviceId)) {
          set({ error: describeError(err) });
        }
      } finally {
        if (current(deviceId)) {
          set({ loading: false });
        }
      }
    },

    close: () => set(CLOSED),

    run: async (tool) => {
      const { deviceId, platform, running } = get();
      const t = currentTransport();
      if (!deviceId || !t || running) {
        return false;
      }
      set({ running: tool.action, notice: null });
      try {
        const { state } = await request(t, "devices.tool", {
          device_id: deviceId,
          platform,
          tool,
        });
        if (current(deviceId)) {
          set({ state, error: null, notice: deviceToolNotice(tool) });
        }

        return true;
      } catch (err) {
        if (current(deviceId)) {
          set({ error: describeError(err) });
        }

        return false;
      } finally {
        if (current(deviceId)) {
          set({ running: null });
        }
      }
    },

    press: async (button) => {
      const { deviceId, platform } = get();
      const t = currentTransport();
      if (!deviceId || !t) {
        return;
      }
      try {
        await request(t, "devices.button", {
          device_id: deviceId,
          platform,
          button,
        });
        if (current(deviceId)) {
          set({ error: null });
        }
      } catch (err) {
        if (current(deviceId)) {
          set({ error: describeError(err) });
        }
      }
    },

    takeScreenshot: async () => {
      const { deviceId, platform, capturing } = get();
      const t = currentTransport();
      if (!deviceId || !t || capturing) {
        return;
      }
      set({ capturing: true });
      try {
        const { png } = await request(t, "devices.screenshot", {
          device_id: deviceId,
          platform,
        });
        if (current(deviceId)) {
          set({ screenshot: `data:image/png;base64,${png}`, error: null });
        }
      } catch (err) {
        if (current(deviceId)) {
          set({ error: describeError(err) });
        }
      } finally {
        if (current(deviceId)) {
          set({ capturing: false });
        }
      }
    },
  };
});

/** Whether this browser can put an image on the clipboard. */
export function canCopyImage(): boolean {
  return (
    typeof ClipboardItem !== "undefined" &&
    typeof navigator.clipboard?.write === "function"
  );
}

export async function copyImage(dataUrl: string): Promise<void> {
  const blob = await (await fetch(dataUrl)).blob();
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}
