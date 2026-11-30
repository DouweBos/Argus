/** Home's teammates with a message you haven't read; their duty reports arrive as messages. */

import { useMemo } from "react";
import { HomeLink, HomeSection } from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { unreadTeammates, useTeammatesStore } from "../../stores/teammates";
import { TeammateRow } from "./TeammateRow";

const LIMIT = 3;

export function HomeTeammates() {
  const summaries = useTeammatesStore((s) => s.summaries);
  const unread = useMemo(() => unreadTeammates(summaries), [summaries]);
  if (unread.length === 0) {
    return null;
  }

  return (
    <HomeSection
      actions={
        <HomeLink onClick={() => appNavigate({ name: "teammates" })}>
          View all
        </HomeLink>
      }
      note={`${unread.length} unread`}
      title="Teammates"
    >
      {unread.slice(0, LIMIT).map((summary) => (
        <TeammateRow
          key={summary.teammate.id}
          avatarSize={32}
          summary={summary}
          onOpen={() =>
            appNavigate({
              name: "teammate",
              teammateId: summary.teammate.id,
              page: "chat",
              threadId: null,
            })
          }
        />
      ))}
    </HomeSection>
  );
}
