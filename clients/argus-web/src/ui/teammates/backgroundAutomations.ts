import type { RemoteAutomation } from "@argus/remote-protocol";

/** Automations no teammate owns; duties live on their teammate's page. */
export function standaloneAutomations<
  T extends Pick<RemoteAutomation, "teammate_id">,
>(automations: T[]): T[] {
  return automations.filter((a) => !a.teammate_id);
}

/** The Background automations row's subtitle, worded as on the Mac and iPhone. */
export function backgroundAutomationsSubtitle(
  automations: Pick<RemoteAutomation, "trigger_kind">[],
): string {
  const total = automations.length;
  if (total === 0) {
    return "Playbooks on a clock, no teammate needed";
  }
  const scheduled = automations.filter(
    (a) => a.trigger_kind === "schedule",
  ).length;
  if (scheduled === total) {
    return `${scheduled} on a schedule`;
  }
  const all = `${total} automation${total === 1 ? "" : "s"}`;

  return scheduled === 0 ? all : `${all}, ${scheduled} on a schedule`;
}
