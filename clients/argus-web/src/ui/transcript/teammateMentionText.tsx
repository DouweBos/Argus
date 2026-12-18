/**
 * A person's message with each known `@handle` drawn as a teammate pill that
 * opens the teammate's page. Unknown handles and file paths stay as typed.
 * See spec/composites/teammate-mentions.md.
 */

import { type ReactNode, useMemo } from "react";
import { routeToPath } from "@argus/client-core";
import { EntityPill, TeammateAvatar } from "@argus/peacock";
import type { Teammate } from "@argus/remote-protocol";
import { splitTeammateMentions } from "../../lib/teammateMentions";
import { useTeammatesByHandle } from "../teammates/useMentionableTeammates";
import { openEntityLink } from "./entityLinks";

function TeammatePill({ teammate }: { teammate: Teammate }) {
  return (
    <EntityPill
      kind="teammate"
      title={`@${teammate.handle}`}
      icon={
        <TeammateAvatar
          avatar={teammate.avatar}
          color={teammate.color}
          name={teammate.name}
          size={14}
        />
      }
      onOpen={() =>
        openEntityLink(
          routeToPath({ view: "teammates", teammateId: teammate.id }),
        )
      }
    >
      {teammate.name}
    </EntityPill>
  );
}

function renderMentions(
  text: string,
  byHandle: ReadonlyMap<string, Teammate>,
): ReactNode {
  const segments = splitTeammateMentions(text, byHandle);
  if (segments.length === 1 && segments[0]!.kind === "text") {
    return text;
  }

  return segments.map((segment, i) =>
    segment.kind === "text" ? (
      segment.text
    ) : (
      <TeammatePill key={i} teammate={segment.teammate} />
    ),
  );
}

/** Renders a user message's text with teammate pills; undefined while no teammate can be named. */
export function useUserTextRenderer():
  | ((text: string) => ReactNode)
  | undefined {
  const byHandle = useTeammatesByHandle();

  return useMemo(
    () =>
      byHandle.size === 0
        ? undefined
        : (text: string) => renderMentions(text, byHandle),
    [byHandle],
  );
}
