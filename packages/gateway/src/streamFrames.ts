/**
 * Length-prefixed frames (u32 big-endian) for a byte stream such as the local
 * UI socket, each carrying the tagged plaintext a WebSocket message would.
 */

/** Matches the gateway's `MAX_PAYLOAD`; a transcript page can be large. */
const MAX_FRAME = 64 * 1024 * 1024;

/** Split a byte stream into length-prefixed frames. */
export function frameReader(
  onFrame: (frame: Uint8Array) => void,
  onError: () => void,
): (chunk: Buffer) => void {
  let buffer = Buffer.alloc(0);

  return (chunk) => {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = buffer.readUInt32BE(0);
      if (length > MAX_FRAME) {
        onError();

        return;
      }
      if (buffer.length < 4 + length) {
        return;
      }
      onFrame(new Uint8Array(buffer.subarray(4, 4 + length)));
      buffer = buffer.subarray(4 + length);
    }
  };
}

export function encodeFrame(bytes: Uint8Array): Buffer {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(bytes.length, 0);

  return Buffer.concat([header, bytes]);
}
