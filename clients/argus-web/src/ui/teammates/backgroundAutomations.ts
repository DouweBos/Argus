import type { RemoteAutomation } from "@argus/remote-protocol";

/** Automations no teammate owns; duties live on their teammate's page. */
export function standaloneAutomations<
  T extends Pick<RemoteAutomation, "teammate_id">,
>(automations: T[]): T[] {
  return automations.filter((a) => !a.teammate_id);
}
