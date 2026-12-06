/**
 * Which app an account member is. Argus is the default; an embedder (Proteus)
 * declares its own id and label, signed into the member like its keys.
 */

import type { AccountMember, MemberApp } from "./schema";
import { appSigningBytes, signB64, toB64, verifyB64 } from "./sign";

export const DEFAULT_MEMBER_APP = "argus";

/** What an embedder declares: an app token and, optionally, how to call it. */
export interface MemberAppIdentity {
  id: string;
  label?: string;
}

const APP_NAMES: Record<string, string> = {
  argus: "Argus",
  proteus: "Proteus",
};

/** The app id a member joined as; members from before apps are Argus. */
export function memberAppId(member: { app?: MemberApp }): string {
  return member.app?.id ?? DEFAULT_MEMBER_APP;
}

/** The app's display name: its own label, a known name, or the token itself. */
export function appDisplayName(app: MemberAppIdentity): string {
  if (app.label) {
    return app.label;
  }

  return APP_NAMES[app.id] ?? app.id.charAt(0).toUpperCase() + app.id.slice(1);
}

export function memberAppLabel(member: { app?: MemberApp }): string {
  return appDisplayName(member.app ?? { id: DEFAULT_MEMBER_APP });
}

/** "Proteus runner on Douwe's MacBook". */
export function memberTitle(member: { name: string; app?: MemberApp }): string {
  return `${memberAppLabel(member)} on ${member.name}`;
}

/** Sign `app` with the member's own key. */
export function signMemberApp(
  member: { id: string; sign_pub: string },
  app: MemberAppIdentity,
  signPriv: string,
): MemberApp {
  return {
    id: app.id,
    ...(app.label ? { label: app.label } : {}),
    sig: signB64(appSigningBytes(member, app), signPriv),
  };
}

/** {@link signMemberApp} for a key that signs asynchronously. */
export async function signMemberAppWith(
  member: { id: string; sign_pub: string },
  app: MemberAppIdentity,
  sign: (message: Uint8Array) => Promise<Uint8Array>,
): Promise<MemberApp> {
  return {
    id: app.id,
    ...(app.label ? { label: app.label } : {}),
    sig: toB64(await sign(appSigningBytes(member, app))),
  };
}

/** True when the member carries no app, or one its own key signed. */
export function memberAppVerified(member: AccountMember): boolean {
  return (
    !member.app ||
    verifyB64(
      appSigningBytes(member, member.app),
      member.app.sig,
      member.sign_pub,
    )
  );
}

/** Whether a recorded member still says what the subject declared. */
export function sameMemberApp(
  recorded: { app?: MemberApp },
  declared: { app?: MemberApp },
): boolean {
  return (
    memberAppId(recorded) === memberAppId(declared) &&
    (recorded.app?.label ?? "") === (declared.app?.label ?? "")
  );
}
