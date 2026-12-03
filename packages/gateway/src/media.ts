/**
 * The gateway's plaintext framing: one tag byte, then a JSON envelope or a
 * binary media message (H.264 config/frame or a JPEG) the client decodes.
 */

/** An H.264 decoder configuration, as WebCodecs takes it. */
export interface MediaConfig {
  codec: string;
  codedWidth: number;
  codedHeight: number;
  description: Uint8Array;
}

const encoder = new TextEncoder();

/** Plaintext tag distinguishing JSON envelopes from binary media frames. */
export const TAG_JSON = 0x00;
export const TAG_MEDIA = 0x01;

/** Media message types (first header byte after the tag). */
export const MEDIA_CONFIG = 0;
export const MEDIA_FRAME = 1;
export const MEDIA_JPEG = 2;

/** Drop delta frames once the socket's send buffer exceeds this (bytes). */
export const BACKPRESSURE_LIMIT = 1_000_000;

let nextStreamId = 1;
export function allocStreamId(): number {
  const id = nextStreamId;
  nextStreamId = (nextStreamId + 1) & 0xffff || 1;

  return id;
}

/** Build the binary body (after the media tag) for a config message. */
export function buildConfigBody(
  streamId: number,
  config: MediaConfig,
): Uint8Array {
  const codec = encoder.encode(config.codec);
  const body = new Uint8Array(
    12 + 5 + codec.length + config.description.length,
  );
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_CONFIG);
  view.setUint8(1, 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, 0, true);
  view.setUint16(12, config.codedWidth, true);
  view.setUint16(14, config.codedHeight, true);
  view.setUint8(16, codec.length);
  body.set(codec, 17);
  body.set(config.description, 17 + codec.length);

  return body;
}

/** Build the binary body (after the media tag) for a frame message. */
export function buildFrameBody(
  streamId: number,
  data: Uint8Array,
  keyFrame: boolean,
  timestamp: number,
): Uint8Array {
  const body = new Uint8Array(12 + data.length);
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_FRAME);
  view.setUint8(1, keyFrame ? 1 : 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, timestamp, true);
  body.set(data, 12);

  return body;
}

/** Build the binary body for a standalone JPEG frame (embedded browser). */
export function buildJpegBody(
  streamId: number,
  data: Uint8Array,
  timestamp: number,
): Uint8Array {
  const body = new Uint8Array(12 + data.length);
  const view = new DataView(body.buffer);
  view.setUint8(0, MEDIA_JPEG);
  view.setUint8(1, 0);
  view.setUint16(2, streamId, true);
  view.setFloat64(4, timestamp, true);
  body.set(data, 12);

  return body;
}
