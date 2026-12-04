/** Touch, button and keyboard input for a captured iOS device. */

import {
  type DeviceInput,
  HID_COMMAND,
  HID_ENTER,
  HID_SHIFT,
  HID_V,
  hidUsageForKeyCode,
  isUsHardwareLayout,
  isUsTypeable,
  modifierUsages,
  planText,
  usKeyFor,
} from "@argus/device-stream";
import { appState } from "../../state";
import { conductorText } from "./conductorText";
import { captureSessionFor } from "./iosCapture";
import { simulatorHardwareLayout } from "./keyboardLayout";

/**
 * Keys and text run one at a time per device: a paste takes a few hundred
 * milliseconds, and a Backspace must not overtake the text before it.
 */
const inputQueueByUdid = new Map<string, Promise<unknown>>();

function serialized<T>(udid: string, job: () => Promise<T>): Promise<T> {
  const previous = inputQueueByUdid.get(udid) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(job);
  inputQueueByUdid.set(udid, next);
  next
    .finally(() => {
      if (inputQueueByUdid.get(udid) === next) {
        inputQueueByUdid.delete(udid);
      }
    })
    .catch(() => {});

  return next;
}

/** The capture's input; throws when there's no capture to send it to. */
function inputFor(udid: string): DeviceInput {
  if (!appState.simulators.has(udid)) {
    throw "No active simulator session";
  }
  const session = captureSessionFor(udid);
  if (!session) {
    throw "Simulator bridge is not running";
  }

  return session.input;
}

/**
 * Inject a touch event into the simulator.
 *
 * `x` and `y` are normalized coordinates in [0.0, 1.0].
 * `eventType`: 0 = Down, 1 = Drag, 2 = Up.
 *
 * @throws string if there is no active simulator session for this UDID, or if
 *   the device rejects it.
 */
export async function simulatorTouch(
  udid: string,
  x: number,
  y: number,
  eventType: number,
): Promise<void> {
  await inputFor(udid).touch(x, y, eventType);
}

/**
 * Send a named button press (e.g. "home", "menu") to the simulator with the
 * given UDID, as a down+up pair.
 *
 * @throws string if there is no active session for this UDID, or the device
 *   rejects it.
 */
export async function simulatorButton(
  udid: string,
  button: string,
): Promise<void> {
  await inputFor(udid).button(button);
}

/**
 * Send a raw keyboard event (down or up) to the active simulator.
 *
 * Unlike {@link simulatorButton}, this accepts an arbitrary macOS virtual
 * keycode with no name mapping and no automatic down+up pairing. Modifiers are
 * pressed around the key from `modifierFlags`.
 *
 * @throws string if there is no active session, or the device rejects it.
 */
export async function simulatorKeyboard(
  udid: string,
  keyCode: number,
  modifierFlags: number,
  isDown: boolean,
): Promise<void> {
  const input = inputFor(udid);

  const usage = hidUsageForKeyCode(keyCode);
  if (usage === null) {
    throw `Keyboard failed: no HID usage for key code ${String(keyCode)}`;
  }

  // Modifiers are plain key presses to the guest: hold them around the key so
  // chords land, pressing before the key down and releasing after the key up.
  const modifiers = modifierUsages(modifierFlags);
  await serialized(udid, async () => {
    for (const modifier of isDown ? modifiers : []) {
      await input.key(modifier, true);
    }
    await input.key(usage, isDown);
    for (const modifier of isDown ? [] : modifiers) {
      await input.key(modifier, false);
    }
  });
}

async function press(input: DeviceInput, usages: number[]): Promise<void> {
  for (const usage of usages) {
    await input.key(usage, true);
  }
  for (const usage of [...usages].reverse()) {
    await input.key(usage, false);
  }
}

/** How a piece of text reached the device. */
export type TextMethod = "conductor" | "keys" | "paste";

/**
 * Type arbitrary Unicode into the simulator. Text a US keyboard types goes in
 * as HID keys while the device reads them through a US layout; anything else
 * is typed through conductor's input socket, or failing that put on the
 * device's pasteboard and pasted with ⌘V. Trailing newlines are Return presses.
 *
 * @throws string if there is no active session, or the device can't take it.
 */
export async function simulatorText(
  udid: string,
  text: string,
): Promise<TextMethod> {
  const input = inputFor(udid);

  return serialized(udid, async () => {
    const usLayout = isUsHardwareLayout(
      await simulatorHardwareLayout(udid, input),
    );
    const steps = planText(text, (body) => usLayout && isUsTypeable(body));
    let method: TextMethod = "keys";
    for (const step of steps) {
      if (step.kind === "enter") {
        await press(input, [HID_ENTER]);
      } else if (step.kind === "type") {
        for (const char of step.text) {
          const key = usKeyFor(char);
          if (key) {
            await press(
              input,
              key.shift ? [HID_SHIFT, key.usage] : [key.usage],
            );
          }
        }
      } else if (await conductorText(udid, step.text)) {
        method = "conductor";
      } else {
        if (!input.setPasteboard) {
          throw "This device can't take typed text beyond plain ASCII";
        }
        await input.setPasteboard(step.text);
        await press(input, [HID_COMMAND, HID_V]);
        method = "paste";
      }
    }

    return method;
  });
}
