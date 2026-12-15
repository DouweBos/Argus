/** The front desk's identity, light enough for the gateway's status reads. */

import type { Teammate } from "./models";
import { teammateCache } from "./registry";

export const FRONT_DESK_TEMPLATE_ID = "front-desk";

export function frontDesk(): Teammate | null {
  return (
    teammateCache().find((t) => t.template_id === FRONT_DESK_TEMPLATE_ID) ??
    null
  );
}

export function isFrontDesk(teammate: Pick<Teammate, "template_id">): boolean {
  return teammate.template_id === FRONT_DESK_TEMPLATE_ID;
}

export function isFrontDeskId(teammateId: string): boolean {
  return frontDesk()?.id === teammateId;
}
