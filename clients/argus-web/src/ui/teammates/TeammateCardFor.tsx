/** One teammate's card on `/teammates`, with its right-click menu. */

import type { RemoteAutomation, TeammateSummary } from "@argus/remote-protocol";
import { useState } from "react";
import { formatRelative } from "@argus/client-core";
import {
  ContextMenu,
  type ContextMenuItem,
  type ContextMenuPosition,
  Icons,
  TeammateCard,
} from "@argus/peacock";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { showTeammatePage } from "./teammateNav";
import { teammateFooter, teammateMessage, teammateMessageAt } from "./teammatesList";

export function TeammateCardFor({
  automations,
  summary,
}: {
  automations: RemoteAutomation[];
  summary: TeammateSummary;
}) {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const [menu, setMenu] = useState<ContextMenuPosition | null>(null);
  const { teammate } = summary;
  const messageAt = teammateMessageAt(summary);

  const items: ContextMenuItem[] = [
    {
      label: "Open Conversation",
      icon: <Icons.ChatIcon size={12} />,
      onClick: () => showTeammatePage(teammate.id, "chat"),
    },
    {
      label: "Profile",
      icon: <Icons.PersonIcon size={12} />,
      onClick: () => showTeammatePage(teammate.id, "profile"),
    },
    {
      label: "Duties",
      icon: <Icons.ClockIcon size={12} />,
      onClick: () => showTeammatePage(teammate.id, "duties"),
    },
    {
      label: "Memory",
      icon: <Icons.BookIcon size={12} />,
      onClick: () => showTeammatePage(teammate.id, "memory"),
    },
    // Paused stops its duties and surfaces; talking to it directly still works.
    ...(hasControl
      ? [
          { separator: true as const },
          {
            label: teammate.enabled ? "Pause" : "Resume",
            disabled: !ready,
            onClick: () =>
              void useTeammatesStore
                .getState()
                .setEnabled(teammate.id, !teammate.enabled),
          },
        ]
      : []),
  ];

  return (
    <>
      <TeammateCard
        avatar={teammate.avatar}
        color={teammate.color}
        footer={teammateFooter(summary, automations)}
        handle={teammate.handle}
        message={teammateMessage(summary)}
        name={teammate.name}
        status={summary.working ? "working" : teammate.enabled ? "idle" : "paused"}
        tagline={teammate.tagline.trim()}
        timeLabel={messageAt === null ? null : formatRelative(messageAt)}
        unread={summary.has_unread_report}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY });
        }}
        onOpen={() => showTeammatePage(teammate.id, "chat")}
      />
      {menu && (
        <ContextMenu items={items} position={menu} onClose={() => setMenu(null)} />
      )}
    </>
  );
}
