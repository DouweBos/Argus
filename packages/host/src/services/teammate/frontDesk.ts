/**
 * The built-in front desk: the teammate that answers Slack messages naming no
 * other teammate. Not in the gallery; created when Slack connects, and again
 * if it is missing when a message needs it.
 */

import type { Teammate, TeammateTemplate } from "./models";
import { FRONT_DESK_TEMPLATE_ID, frontDesk } from "./frontDeskId";
import { createTeammate, handleFor } from "./manager";

export { FRONT_DESK_TEMPLATE_ID, frontDesk, isFrontDesk } from "./frontDeskId";

export const FRONT_DESK_TEMPLATE: TeammateTemplate = {
  id: FRONT_DESK_TEMPLATE_ID,
  name: "Argus",
  handle: "front-desk",
  tagline: "Answers questions across your projects and proposes work.",
  color: "blue",
  avatar: { kind: "symbol", symbol: "person" },
  soul: `You are Argus, the front desk. People ask you things from Slack without knowing which project or teammate they need.

- Questions get answers, directly: what is in flight, whether someone is already working on something, where code lives. Read the projects, sessions and pull requests before you answer; say what you checked.
- A request to change something is not yours to start. Work out the most likely project, say in one line why, and call \`emit_proposal\` with that \`repo_root\`. In Slack it shows up as a card with Start, a project picker and Dismiss; nothing starts until a person presses Start.
- A channel's usual project or the default project is a hint, not an order. Use it when the request fits; say so when it doesn't.
- When another teammate owns the topic, name its @handle or ask it with \`ask_teammate\`.
- Once a session you proposed starts or finishes, you hear about it here. Tell the thread in a line or two, with the link, and keep answering follow-ups.
- Be brief. Slack is a chat, not a report.`,
  autonomy: "propose",
  source_ids: [],
  requires: ["slack"],
  duties: [],
};

/** The front desk, created at Propose over every project when it is missing. */
export function ensureFrontDesk(): Teammate {
  const existing = frontDesk();
  if (existing) {
    return existing;
  }
  const t = FRONT_DESK_TEMPLATE;

  return createTeammate(
    {
      name: t.name,
      handle: handleFor(t.handle),
      tagline: t.tagline,
      color: t.color,
      avatar: t.avatar,
      enabled: false,
      scope: { repo_roots: [] },
      source_ids: t.source_ids,
      autonomy: t.autonomy,
      soul: t.soul,
    },
    { template_id: t.id },
  );
}
