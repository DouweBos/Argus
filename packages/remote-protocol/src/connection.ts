/**
 * Connection-level methods: transport machinery that changes how this socket
 * is served, so — like `transfer.*` and `huddle.*` — they're answered on the
 * connection itself and never reach the command registry.
 */

import { z } from "zod";

/**
 * Admin-only. Switches a raw (admin) connection to the console's event shaping:
 * typed agent/session/notification events plus raw broadcasts minus the agent
 * kinds the typed dialect already carries. Tiers are unchanged. Returns `{}`.
 */
export const CONNECTION_TYPED_EVENTS = "connection.typed_events";

export const ConnectionTypedEventsParams = z.object({ on: z.boolean() });
export type ConnectionTypedEventsParams = z.infer<
  typeof ConnectionTypedEventsParams
>;

/**
 * Any connection. What the client understands beyond the baseline protocol,
 * so the host can send newer shapes only to clients that read them. Replaces
 * whatever an earlier call declared. Returns `{}`.
 */
export const CONNECTION_FEATURES = "connection.features";

/** Transcript images carry `sha256`, `bytes` and size, fetched through `agents.chat_image`; raw transcripts keep refs instead of inline data. */
export const CLIENT_FEATURE_IMAGE_REFS = "image_refs";

export const ConnectionFeaturesParams = z.object({
  features: z.array(z.string().max(64)).max(64),
});
export type ConnectionFeaturesParams = z.infer<typeof ConnectionFeaturesParams>;
