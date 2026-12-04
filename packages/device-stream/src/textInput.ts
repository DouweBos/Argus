/**
 * Typing arbitrary Unicode into a device. Text a US keyboard can type goes out
 * as key presses; anything else (é, ß, emoji, CJK, or any text when the device
 * reads its keys through another layout) is pasted from the device's clipboard.
 */

/** One thing to do on the device, in order. */
export type TextStep =
  | { kind: "enter" }
  | { kind: "paste"; text: string }
  | { kind: "type"; text: string };

/**
 * Split text into steps. Trailing newlines become Return presses so a pasted
 * line still submits; the rest is typed when `canType` accepts all of it and
 * pasted otherwise, never half-and-half, so one paste keeps its order.
 */
export function planText(
  text: string,
  canType: (text: string) => boolean,
): TextStep[] {
  const body = text.replace(/[\r\n]+$/, "");
  const trailing = text.slice(body.length).replace(/\r\n/g, "\n");
  const enters: TextStep[] = Array.from(
    { length: [...trailing].filter((c) => c === "\n" || c === "\r").length },
    () => ({ kind: "enter" }),
  );
  if (body === "") {
    return enters;
  }
  if (!canType(body)) {
    return [{ kind: "paste", text: body }, ...enters];
  }
  const steps: TextStep[] = [];
  body.split(/\r\n|\r|\n/).forEach((line, index) => {
    if (index > 0) {
      steps.push({ kind: "enter" });
    }
    if (line !== "") {
      steps.push({ kind: "type", text: line });
    }
  });

  return [...steps, ...enters];
}

/** A key on the HID keyboard page, and whether Shift is held for it. */
export interface UsKey {
  usage: number;
  shift: boolean;
}

const HID_RETURN = 0x28;
const HID_TAB = 0x2b;
const HID_SPACE = 0x2c;
/** Left Shift. */
export const HID_SHIFT = 0xe1;
/** Left GUI, i.e. Command. */
export const HID_COMMAND = 0xe3;
/** `V`, which sits in the same place on QWERTY, QWERTZ and AZERTY. */
export const HID_V = 0x19;
export const HID_ENTER = HID_RETURN;

/** Unshifted and shifted characters on the US layout's symbol keys. */
const US_SYMBOLS: [number, string, string][] = [
  [0x1e, "1", "!"],
  [0x1f, "2", "@"],
  [0x20, "3", "#"],
  [0x21, "4", "$"],
  [0x22, "5", "%"],
  [0x23, "6", "^"],
  [0x24, "7", "&"],
  [0x25, "8", "*"],
  [0x26, "9", "("],
  [0x27, "0", ")"],
  [0x2d, "-", "_"],
  [0x2e, "=", "+"],
  [0x2f, "[", "{"],
  [0x30, "]", "}"],
  [0x31, "\\", "|"],
  [0x33, ";", ":"],
  [0x34, "'", '"'],
  [0x35, "`", "~"],
  [0x36, ",", "<"],
  [0x37, ".", ">"],
  [0x38, "/", "?"],
];

const US_KEYS: ReadonlyMap<string, UsKey> = (() => {
  const keys = new Map<string, UsKey>();
  for (let i = 0; i < 26; i++) {
    keys.set(String.fromCharCode(97 + i), { usage: 0x04 + i, shift: false });
    keys.set(String.fromCharCode(65 + i), { usage: 0x04 + i, shift: true });
  }
  for (const [usage, plain, shifted] of US_SYMBOLS) {
    keys.set(plain, { usage, shift: false });
    keys.set(shifted, { usage, shift: true });
  }
  keys.set(" ", { usage: HID_SPACE, shift: false });
  keys.set("\t", { usage: HID_TAB, shift: false });
  keys.set("\n", { usage: HID_RETURN, shift: false });

  return keys;
})();

/** The US-layout key for a character, or null when no single key types it. */
export function usKeyFor(char: string): UsKey | null {
  return US_KEYS.get(char) ?? null;
}

/** Every character can be typed on a US keyboard. */
export function isUsTypeable(text: string): boolean {
  for (const char of text) {
    if (!US_KEYS.has(char)) {
      return false;
    }
  }

  return true;
}

/** Printable ASCII, which Android's virtual keyboard map can type. */
export function isAsciiTypeable(text: string): boolean {
  return /^[\x20-\x7e\t\n]*$/.test(text);
}
