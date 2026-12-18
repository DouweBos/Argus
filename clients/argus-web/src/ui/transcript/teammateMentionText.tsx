/**
 * A person's message with each known `@handle` drawn as a teammate pill that
 * opens the teammate's page. A handle the message recorded names its teammate
 * by id, under its current name, and stays plain text once that teammate is
 * deleted. Unknown handles and file paths stay as typed.
 * See spec/composites/teammate-mentions.md.
 */

import { type ReactNode, useMemo } from "react";
import { routeToPath } from "@argus/client-core";
import { EntityPill, TeammateAvatar } from "@argus/peacock";
import type { Teammate } from "@argus/remote-protocol";
import {
  mentionTargets,
  type RecordedMention,
  splitTeammateMentions,
} from "../../lib/teammateMentions";
import {
  useTeammatesByHandle,
  useTeammatesById,
} from "../teammates/useMentionableTeammates";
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
  targets: ReadonlyMap<string, Teammate | null>,
): ReactNode {
  const segments = splitTeammateMentions(text, targets);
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

/**
 * Renders a user message's text with teammate pills, given the teammates it
 * recorded; undefined while no teammate can be named.
 */
export function useUserTextRenderer(
  recorded: readonly RecordedMention[] | undefined,
): ((text: string) => ReactNode) | undefined {
  const byHandle = useTeammatesByHandle();
  const byId = useTeammatesById();

  return useMemo(() => {
    if (byHandle.size === 0) {
      return undefined;
    }
    const targets = mentionTargets(recorded, byHandle, byId);

    return (text: string) => renderMentions(text, targets);
  }, [byHandle, byId, recorded]);
}
