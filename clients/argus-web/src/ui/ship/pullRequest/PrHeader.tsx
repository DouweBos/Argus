/** The pull request's title, state, author, branches and size, and Open on the code host. */

import type { RemotePullRequestDetail } from "@argus/remote-protocol";
import {
  codeHostName,
  prStateLabel,
  relativeTime,
  sizeBarSegments,
} from "@argus/client-core";
import { Button, Icons, PullRequestTitleHeader } from "@argus/peacock";

export function PrHeader({ detail }: { detail: RemotePullRequestDetail }) {
  const host = codeHostName(detail.url);

  return (
      <PullRequestTitleHeader
        state={prStateLabel({
          merged: detail.merged,
          state: detail.state,
          isDraft: detail.is_draft,
        })}
        title={detail.title}
        author={detail.author}
        avatarUrl={detail.author_avatar_url}
        headRef={detail.head_ref}
        baseRef={detail.base_ref}
        opened={detail.created_at ? relativeTime(detail.created_at) : null}
        additions={detail.additions}
        deletions={detail.deletions}
        size={sizeBarSegments(detail.additions, detail.deletions)}
        actions={
          <Button
            variant="ghost"
            size="sm"
            title={`Open on ${host}`}
            aria-label={`Open on ${host}`}
            onClick={() =>
              window.open(detail.url, "_blank", "noopener,noreferrer")
            }
          >
            <Icons.WebIcon size={14} />
          </Button>
        }
      />
  );
}
