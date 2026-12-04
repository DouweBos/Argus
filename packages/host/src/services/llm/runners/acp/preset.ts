/**
 * What tells one ACP agent from another: how to start it, how to install and
 * sign in to it, and the few quirks its vendor needs worked around.
 */

import type { AuthProbeSpec } from "../authProbe";
import type { CanonicalPermissionMode } from "@argus/agent-runner";

export interface AcpPreset {
  /** Runner id, e.g. `gemini`. */
  id: string;
  displayName: string;
  /** Binaries to look for on PATH; the first found runs. */
  bins: string[];
  /** Arguments that start the agent's ACP server. */
  args: string[] | ((binPath: string) => Promise<string[]>);
  /** How to install the CLI, shown when it's missing. */
  installHint: string;
  /** How to sign in, shown when the agent says it isn't. */
  loginHint: string;
  /** What the picker's Install runs in a terminal; absent when there's only a page. */
  installCommand?: string;
  /** Where to install it from when there's no command. */
  installUrl?: string;
  /** What the picker's Sign in runs in a terminal; absent for a user's own agent. */
  loginCommand?: string;
  /** What Accounts' Sign Out runs in a terminal; absent when the CLI has none. */
  logoutCommand?: string;
  /** How to ask the CLI whether it's signed in; absent when it can't say. */
  authStatus?: AuthProbeSpec;
  /** Auth method to call when `session/new` says it needs one. */
  authMethodId?: string | (() => string);
  /** The agent's own mode id for an Argus mode (first one it offers wins). */
  modeIds?: Partial<Record<CanonicalPermissionMode, string[] | string>>;
  /** The agent reports one mode but enforces a saved one; set it on start regardless. */
  setModeOnStart?: boolean;
  /** Session config values for an Argus mode (e.g. an autopilot switch). */
  configFor?: (mode: CanonicalPermissionMode) => Record<string, string>;
  /** The agent saves "always allow" beyond the session, so Argus never picks it. */
  noAlwaysAllow?: boolean;
  /** How it resumes a conversation, when it gets this wrong on its own. */
  resumeVia?: "load" | "resume";
  initializeMeta?: Record<string, unknown>;
  /** `_meta` on the client capabilities sent at `initialize`. */
  clientMeta?: Record<string, unknown>;
  cancelMeta?: Record<string, unknown>;
  /** Carries the system prompt in `session/new`'s `_meta` instead of the first prompt. */
  sessionMeta?: (systemPrompt: string) => Record<string, unknown>;
  env?: Record<string, string>;
}
