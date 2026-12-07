/**
 * Which app this browser joins an account as. Argus by default; an app
 * embedding the web client (Proteus) declares its own before the account
 * boots, and the browser signs it into its member with its own key.
 */

import type { MemberApp, MemberAppIdentity } from "@argus/remote-protocol/account";
import {
  DEFAULT_MEMBER_APP,
  MemberDeviceKind,
  memberAppId,
  normalizeMemberName,
} from "@argus/remote-protocol/account";

export type { MemberAppIdentity };

let declared: MemberAppIdentity = { id: DEFAULT_MEMBER_APP };

/** Call before the account boots; e.g. `provideMemberApp({ id: "proteus" })`. */
export function provideMemberApp(app: MemberAppIdentity): void {
  if (!MemberDeviceKind.safeParse(app.id).success) {
    throw new Error(`Not an app id: ${app.id}`);
  }
  const label = app.label === undefined ? undefined : normalizeMemberName(app.label);
  if (label === null) {
    throw new Error("App labels are 1–64 characters on one line.");
  }
  declared = label ? { id: app.id, label } : { id: app.id };
}

export function memberAppIdentity(): MemberAppIdentity {
  return declared;
}

/** Whether a host runs this client's app; another app's hosts on a shared account can't serve it. */
export function isOwnAppHost(host: { appId: string }): boolean {
  return host.appId === declared.id;
}

/** Whether a recorded member is the app `app` declares (no sig involved). */
export function isDeclaredApp(
  recorded: { app?: MemberApp },
  app: MemberAppIdentity,
): boolean {
  return (
    memberAppId(recorded) === app.id && (recorded.app?.label ?? "") === (app.label ?? "")
  );
}
