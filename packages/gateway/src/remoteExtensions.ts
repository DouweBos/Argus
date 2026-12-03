import type { Capability } from "@argus/remote-protocol";
import { REMOTE_METHODS } from "@argus/remote-protocol";

/** Who is calling an extension method. Deliberately narrow: no transport, no scope. */
export interface RemoteExtensionContext {
  deviceId: string;
  connectionId: string;
}

export interface RemoteExtension {
  /** `monitor` for reads, `control` for anything that acts or spends. Never `admin`. */
  tier: Exclude<Capability, "admin">;
  handler: (params: unknown, ctx: RemoteExtensionContext) => Promise<unknown>;
}

const extensions = new Map<string, RemoteExtension>();

/**
 * Lets a host embedder (e.g. Playable) answer its own dotted gateway methods.
 * Scoped grants never reach them; built-in methods can't be shadowed.
 */
export function registerRemoteExtension(
  method: string,
  extension: RemoteExtension,
): () => void {
  if (!/^[a-z][a-z0-9_]*\.[a-z0-9_.]+$/.test(method)) {
    throw new Error(`extension method must be dotted snake_case: ${method}`);
  }
  if (method in REMOTE_METHODS) {
    throw new Error(`extension method shadows a built-in: ${method}`);
  }
  if (extensions.has(method)) {
    throw new Error(`extension method already registered: ${method}`);
  }
  extensions.set(method, extension);

  return () => {
    if (extensions.get(method) === extension) {
      extensions.delete(method);
    }
  };
}

export function remoteExtension(method: string): RemoteExtension | undefined {
  return extensions.get(method);
}
