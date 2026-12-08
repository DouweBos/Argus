/** A teammate as one inbox line — who, what it is on, when — shared by the list and Home. */

import type { ReactNode } from "react";
import type { TeammateSummary } from "@argus/remote-protocol";
import { formatRelative } from "@argus/client-core";
import {
  Badge,
  InboxItemRow,
  StatusDot,
  TeammateAvatar,
  TeammateThreadSurfaceIcon,
} from "@argus/peacock";
import {
  teammateLastActivityAt,
  teammatePreview,
  teammatePreviewSurface,
} from "./teammateRowText";

export function TeammateRow({
  actions,
  avatarSize = 40,
  summary,
  onOpen,
}: {
  actions?: ReactNode;
  avatarSize?: number;
  summary: TeammateSummary;
  onOpen: () => void;
}) {
  const { teammate } = summary;
  const lastActivity = teammateLastActivityAt(summary);
  const surface = teammatePreviewSurface(summary);

  return (
    <InboxItemRow
      actions={actions}
      leading={
        <TeammateAvatar
          avatar={teammate.avatar}
          color={teammate.color}
          name={teammate.name}
          size={avatarSize}
        />
      }
      meta={
        <>
          {lastActivity !== null && formatRelative(lastActivity)}
          {summary.has_unread_report && (
            <StatusDot aria-label="New report" tone="accent" />
          )}
        </>
      }
      subtitle={
        summary.working ? (
          <StatusDot label={teammatePreview(summary)} pulse tone="accent" />
        ) : (
          teammatePreview(summary)
        )
      }
      subtitleIcon={surface && <TeammateThreadSurfaceIcon size={10} surface={surface} />}
      title={
        <>
          {teammate.name}{" "}
          {!teammate.enabled && (
            <Badge size="tag" tone="neutral">
              Paused
            </Badge>
          )}
        </>
      }
      onOpen={onOpen}
    />
  );
}
