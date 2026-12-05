/**
 * A device's H.264 stream (devices.watch) decoded onto a canvas with WebCodecs,
 * subscribed while connected and torn down on unmount or disconnect.
 */

import { useEffect, useRef, useState } from "react";
import { H264CanvasDecoder } from "@argus/remote-client";
import type { RemotePlatform } from "../lib/protocol";
import { useConnectionStore } from "../stores/connection";
import { useDevicesStore } from "../stores/devices";

export type DeviceStreamStatus = "connecting" | "streaming" | "error" | "novideo";

/** No frame by then: the device is booted but not producing a decodable stream. */
const NO_VIDEO_TIMEOUT_MS = 10_000;

export function useDeviceStream(deviceId: string, platform: RemotePlatform) {
  const connection = useConnectionStore((s) => s.connection);
  const watchDevice = useDevicesStore((s) => s.watchDevice);
  const unwatchDevice = useDevicesStore((s) => s.unwatchDevice);
  const registerMediaSink = useDevicesStore((s) => s.registerMediaSink);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Rendered dimensions drive the stage's fit and its touch mapping, so they
  // are state rather than a ref.
  const [dims, setDims] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState<DeviceStreamStatus>("connecting");
  const supported = H264CanvasDecoder.supported;

  useEffect(() => {
    if (!supported || connection !== "ready") {
      return;
    }
    let cancelled = false;
    let unregister: (() => void) | null = null;
    setStatus("connecting");
    const watchdog = setTimeout(() => {
      if (!cancelled) {
        setStatus((s) => (s === "connecting" ? "novideo" : s));
      }
    }, NO_VIDEO_TIMEOUT_MS);

    const decoder = new H264CanvasDecoder({
      onDimensions: (width, height) => setDims({ width, height }),
      onFirstFrame: () => setStatus("streaming"),
    });
    decoder.attachCanvas(canvasRef.current);

    watchDevice(deviceId, platform)
      .then((streamId) => {
        if (cancelled) {
          unwatchDevice(deviceId).catch(() => {});

          return;
        }
        unregister = registerMediaSink(streamId, (msg) => {
          if (msg.kind === "config") {
            decoder.configure(
              msg.codec,
              msg.codedWidth,
              msg.codedHeight,
              msg.description,
            );
          } else if (msg.kind === "frame") {
            decoder.decode(msg.data, msg.keyFrame, msg.timestamp);
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(watchdog);
      unregister?.();
      decoder.close();
      unwatchDevice(deviceId).catch(() => {});
    };
  }, [
    deviceId,
    platform,
    connection,
    supported,
    watchDevice,
    unwatchDevice,
    registerMediaSink,
  ]);

  return { canvasRef, dims, status, supported };
}
