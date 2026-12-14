/**
 * The description card's Edit. The host has no method to edit a pull
 * request's body yet; once it does, return the Edit button (and its editor)
 * from here and the Overview shows it on the description's header strip.
 */

import type { RemotePullRequestDetail } from "@argus/remote-protocol";
import type { ReactNode } from "react";

export function editDescriptionAction(
  _detail: RemotePullRequestDetail,
  _hasControl: boolean,
): ReactNode {
  return undefined;
}
