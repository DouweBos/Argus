/** The Overview's timeline: comment cards and commit rows on one rail, oldest first. */

import type {
  RemotePullRequestComment,
  RemotePullRequestDetail,
} from "@argus/remote-protocol";
import {
  codeHostName,
  type PrTimelineEntry,
  type ReactionContent,
  relativeTime,
} from "@argus/client-core";
import {
  type BadgeTone,
  PullRequestCommentCard,
  PullRequestCommitRun,
  PullRequestEmptyLine,
  PullRequestNewDivider,
  PullRequestRail,
  PullRequestRailItem,
  PullRequestTextBlocks,
} from "@argus/peacock";
import { capture } from "../../../telemetry/telemetry";
import { copyText, PrReactions, renderPrMarkdown } from "./prParts";

export const PR_NEW_ANCHOR = "pr-timeline-new";

function verdictBadge(
  comment: RemotePullRequestComment,
): { label: string; tone: BadgeTone } | null {
  if (comment.kind !== "review") {
    return null;
  }
  switch (comment.review_state) {
    case "APPROVED":
      return { label: "Approved", tone: "success" };
    case "CHANGES_REQUESTED":
      return { label: "Changes requested", tone: "error" };
    case "COMMENTED":
      return { label: "Reviewed", tone: "neutral" };
    case "DISMISSED":
      return { label: "Dismissed", tone: "neutral" };
    default:
      return null;
  }
}

function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

export function PrTimeline({
  detail,
  entries,
  canReact,
  onReact,
  onQuote,
}: {
  detail: RemotePullRequestDetail;
  entries: PrTimelineEntry[];
  canReact: boolean;
  onReact: (subjectId: string, content: ReactionContent, reacted: boolean) => void;
  onQuote: (body: string) => void;
}) {
  if (entries.length === 0) {
    return <PullRequestEmptyLine>No comments here.</PullRequestEmptyLine>;
  }
  const host = codeHostName(detail.url);

  return (
    <PullRequestRail>
      {entries.map((entry) => {
        if (entry.kind === "new") {
          return <PullRequestNewDivider key="new" id={PR_NEW_ANCHOR} />;
        }
        if (entry.kind === "commits") {
          return (
            <PullRequestRailItem key={entry.id}>
              <PullRequestCommitRun
                commits={entry.commits.map((c) => ({
                  id: c.oid,
                  subject: c.subject,
                  author: c.author,
                  avatarUrl: c.author_avatar_url,
                  age: relativeTime(c.date),
                  shortOid: c.short_oid,
                  onCopy: () => copyText(c.oid),
                  onOpen: c.url ? () => openUrl(c.url) : undefined,
                }))}
              />
            </PullRequestRailItem>
          );
        }
        const c = entry.comment;
        const url = c.url;

        return (
          <PullRequestRailItem key={entry.id}>
            <PullRequestCommentCard
              author={c.author}
              avatarUrl={c.author_avatar_url}
              age={relativeTime(c.created_at)}
              isAuthor={c.is_author}
              verdict={verdictBadge(c)}
              menu={[
                ...(url
                  ? [
                      {
                        label: "Copy link",
                        onClick: () => {
                          copyText(url);
                          capture("web_pull_request_overview_used", {
                            action: "copy_link",
                          });
                        },
                      },
                    ]
                  : []),
                ...(c.body.trim()
                  ? [
                      {
                        label: "Quote reply",
                        onClick: () => onQuote(c.body),
                      },
                    ]
                  : []),
                ...(url
                  ? [{ label: `View on ${host}`, onClick: () => openUrl(url) }]
                  : []),
              ]}
              inline={c.inline_comments.map((ic) => ({
                id: ic.id,
                location: ic.path
                  ? ic.line != null
                    ? `${ic.path}:${ic.line}`
                    : ic.path
                  : null,
                firstLine: ic.body.split("\n")[0] ?? "",
                resolved: ic.is_resolved,
                onView: ic.url ? () => openUrl(ic.url) : undefined,
              }))}
              footer={
                c.reactions.length > 0 || canReact ? (
                  <PrReactions
                    reactions={c.reactions}
                    onToggle={
                      canReact
                        ? (content, reacted) => onReact(c.id, content, reacted)
                        : undefined
                    }
                  />
                ) : undefined
              }
            >
              {c.body_blocks.length > 0 ? (
                <PullRequestTextBlocks
                  blocks={c.body_blocks}
                  renderMarkdown={renderPrMarkdown}
                />
              ) : c.body.trim() ? (
                renderPrMarkdown(c.body)
              ) : null}
            </PullRequestCommentCard>
          </PullRequestRailItem>
        );
      })}
    </PullRequestRail>
  );
}
