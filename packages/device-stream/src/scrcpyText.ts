/** scrcpy control messages for text: typed through its key map, or pasted. */

/** scrcpy caps an injected text message at 300 bytes. */
const INJECT_TEXT_MAX = 300;
/** And a clipboard message at 256 KiB less its header. */
const CLIPBOARD_TEXT_MAX = (1 << 18) - 14;

/** INJECT_TEXT (type 1), one message per 300 bytes of ASCII. */
export function buildInjectTextMessages(text: string): Buffer[] {
  const messages: Buffer[] = [];
  for (let i = 0; i < text.length; i += INJECT_TEXT_MAX) {
    const bytes = Buffer.from(text.slice(i, i + INJECT_TEXT_MAX), "utf8");
    const buf = Buffer.alloc(5 + bytes.length);
    buf.writeUInt8(1, 0);
    buf.writeUInt32BE(bytes.length, 1);
    bytes.copy(buf, 5);
    messages.push(buf);
  }

  return messages;
}

/**
 * SET_CLIPBOARD (type 9) with paste on, so the device pastes it at once.
 * Sequence 0 asks for no acknowledgement.
 */
export function buildSetClipboardMessage(text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  if (bytes.length > CLIPBOARD_TEXT_MAX) {
    throw "Text is too long to paste";
  }
  const buf = Buffer.alloc(14 + bytes.length);
  buf.writeUInt8(9, 0);
  buf.writeBigUInt64BE(0n, 1);
  buf.writeUInt8(1, 9);
  buf.writeUInt32BE(bytes.length, 10);
  bytes.copy(buf, 14);

  return buf;
}

/** `input text` for one ASCII line: spaces as `%s`, quoted for the shell. */
export function adbInputTextCommand(text: string): string {
  const escaped = text.replace(/ /g, "%s").replace(/'/g, `'\\''`);

  return `input text '${escaped}'`;
}
