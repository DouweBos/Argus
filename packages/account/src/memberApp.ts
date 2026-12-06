/**
 * Which app this host and its window join the account as. Argus by default;
 * an embedder (Proteus's runner) declares its own before linking.
 */

import type { MemberApp, MemberAppIdentity } from "@argus/remote-protocol";
import { DEFAULT_MEMBER_APP, signMemberApp } from "@argus/remote-protocol";

let current: MemberAppIdentity = { id: DEFAULT_MEMBER_APP };

/** Embedder hook: e.g. `setMemberApp({ id: "proteus", label: "Proteus runner" })`. */
export function setMemberApp(app: MemberAppIdentity): void {
  current = { id: app.id, ...(app.label ? { label: app.label } : {}) };
}

export function memberApp(): MemberAppIdentity {
  return current;
}

/** This app, signed by the member's own key. */
export function signedMemberApp(
  member: { id: string; sign_pub: string },
  signPriv: string,
): MemberApp {
  return signMemberApp(member, current, signPriv);
}

/** Telemetry bucket for an app id: never a free-form token. */
export function appBucket(app: string): "argus" | "other" | "proteus" {
  return app === "argus" || app === "proteus" ? app : "other";
}
