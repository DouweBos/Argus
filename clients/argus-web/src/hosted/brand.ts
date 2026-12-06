/**
 * Whose name and mark the hosted screens show. Argus by default; an app
 * embedding the hosted flow (Playable) provides its own. The account stays
 * Argus's either way, so copy about the account keeps saying so.
 */

import type { ComponentType } from "react";
import { Icons } from "@argus/peacock";

/** Which app this browser joins the account as; call it next to `provideHostedBrand`. */
export { provideMemberApp } from "../account/memberApp";

export interface HostedBrand {
  name: string;
  Logo: ComponentType<{ size?: number; className?: string }>;
  /** Under "Sign in to …". */
  tagline: string;
}

let brand: HostedBrand = {
  name: "Argus",
  Logo: Icons.ArgusLogo,
  tagline: "Your computers, their agents and simulators — from any browser.",
};

export function provideHostedBrand(next: HostedBrand): void {
  brand = next;
}

export function hostedBrand(): HostedBrand {
  return brand;
}
