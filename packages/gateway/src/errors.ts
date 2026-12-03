import { UNKNOWN_COMMAND } from "@argus/remote-protocol";

export class GatewayError extends Error {
  constructor(
    readonly code:
      | "bad_request"
      | "capability_denied"
      | "internal"
      | "not_found",
    message: string,
    /** Structured payload the client rehydrates (e.g. a serialised GitError). */
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

/**
 * No such method or command on this host — usually a client newer than it.
 * Keeps the old code and text for older clients; `data` is for newer ones.
 */
export function unknownMethodError(
  code: "capability_denied" | "not_found",
  method: string,
  noun: "command" | "method" = "method",
): GatewayError {
  return new GatewayError(code, `unknown ${noun} ${method}`, {
    reason: UNKNOWN_COMMAND,
    method,
  });
}
