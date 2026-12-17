/**
 * The Overview tab: merge box, description, then Comments with the composer
 * above the timeline; the sidebar beside it from 900px, chips below that.
 */

import type {
  RemotePullRequestDetail,
  RemotePullRequestLink,
  RemotePullRequestLinkedIssue,
} from "@argus/remote-protocol";
import { type ReactNode, useState } from "react";
import {
  checksCell,
  closeTitle,
  commentsCell,
  type PrTimelineFilter,
  pullRequestActivity,
  pullRequestTimeline,
  pullRequestVerdict,
  type ReactionContent,
  relativeTime,
  reviewsCell,
  TIMELINE_FILTERS,
  type VerdictAction,
  verdictActionTitle,
  offersBypass,
} from "@argus/client-core";
import {
  Button,
  PullRequestComposer,
  PullRequestDescriptionCard,
  PullRequestEmptyLine,
  PullRequestMergeBox,
  PullRequestNarrowOnly,
  PullRequestOverviewLayout,
  PullRequestTextBlocks,
  SegmentedControl,
  Spinner,
} from "@argus/peacock";
import { capture } from "../../../telemetry/telemetry";
import { PrCheckGroups } from "./PrCheckGroups";
import { PR_NEW_ANCHOR, PrTimeline } from "./PrTimeline";
import { PrSidebar, type PrSidebarActions, PrSidebarChips } from "./PrSidebar";
import { PrReactions, renderPrMarkdown } from "./prParts";
import type { DescriptionEditor } from "./editDescription";
import styles from "./PullRequestDetail.module.css";

const COMMENTS_ANCHOR = "pr-comments";

function scrollTo(id: string): void {
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export interface PrOverviewProps {
  detail: RemotePullRequestDetail;
  /** Pinned when the screen opened, so a refresh doesn't move the New divider. */
  lastVisit: string | null;
  hasControl: boolean;
  busy: boolean;
  draft: string;
  onDraftChange: (draft: string) => void;
  onPost: () => void;
  onVerdict: (action: VerdictAction) => void;
  onReact: (subjectId: string, content: ReactionContent, reacted: boolean) => void;
  onQuote: (body: string) => void;
  onOpenPullRequest: (link: RemotePullRequestLink) => void;
  onOpenIssue: (issue: RemotePullRequestLinkedIssue) => void;
  onCopyBranch: () => void;
  onCheckOut?: () => void;
  onMarkReady?: () => void;
  onClose?: () => void;
  /** Merge with the remembered strategy, for the Ready verdict. */
  mergeAction?: ReactNode;
  /** "Bypass rules and merge", for a blocked PR the viewer may merge as an admin. */
  onBypass: () => void;
  /** The description's Edit, and its editor while editing. */
  description: DescriptionEditor;
}

function describedBy(detail: RemotePullRequestDetail): string {
  const opened = detail.created_at
    ? `${detail.author ?? "Someone"} opened this ${relativeTime(detail.created_at)}`
    : `Opened by ${detail.author ?? "someone"}`;
  if (!detail.last_edited_by) {
    return opened;
  }
  const when = detail.last_edited_at
    ? ` ${relativeTime(detail.last_edited_at)}`
    : "";

  return `${opened} · Last edited by ${detail.last_edited_by}${when}`;
}

export function PrOverviewTab(props: PrOverviewProps) {
  const { detail, hasControl } = props;
  const [filter, setFilter] = useState<PrTimelineFilter>("all");
  const [checksUnfolded, setChecksUnfolded] = useState(false);
  const verdict = pullRequestVerdict(detail);
  const checks = checksCell(detail.checks);
  const activity = pullRequestActivity(detail, props.lastVisit);
  const open = !detail.merged && detail.state === "OPEN";

  const pickFilter = (next: PrTimelineFilter) => {
    setFilter(next);
    capture("web_pull_request_overview_used", { action: `filter_${next}` });
  };
  const showComments = (next: PrTimelineFilter) => {
    setFilter(next);
    capture("web_pull_request_overview_used", { action: "open_cell" });
    requestAnimationFrame(() => scrollTo(COMMENTS_ANCHOR));
  };
  const sidebarActions: PrSidebarActions = {
    showNew: () => {
      setFilter("all");
      capture("web_pull_request_overview_used", { action: "show_new" });
      requestAnimationFrame(() => scrollTo(PR_NEW_ANCHOR));
    },
    openPullRequest: props.onOpenPullRequest,
    openIssue: props.onOpenIssue,
    copyBranch: props.onCopyBranch,
    checkOut: props.onCheckOut,
    markReady: props.onMarkReady,
    close: props.onClose,
  };

  const action =
    verdict.action === "merge" && props.mergeAction ? (
      props.mergeAction
    ) : verdict.action && hasControl ? (
      props.busy ? (
        <Spinner size="sm" />
      ) : (
        <Button
          variant={verdict.action === "delete_branch" ? "secondary" : "primary"}
          size="sm"
          onClick={() => verdict.action && props.onVerdict(verdict.action)}
        >
          {verdictActionTitle(verdict.action)}
        </Button>
      )
    ) : undefined;

  const main = (
    <>
      <PullRequestMergeBox
        verdict={verdict}
        action={action}
        secondaryAction={
          offersBypass(detail, hasControl) && !props.busy ? (
            <Button variant="danger" size="sm" onClick={props.onBypass}>
              Bypass rules and merge
            </Button>
          ) : undefined
        }
        cells={[
          {
            title: "Checks",
            detail: checks.label,
            progress: checks.total > 0 ? checks.progress : null,
            progressTone:
              checks.failing > 0
                ? "danger"
                : checks.pending > 0
                  ? "warning"
                  : "success",
            expanded: checksUnfolded,
            onOpen: () => {
              capture("web_pull_request_checks_used", {
                action: checksUnfolded ? "fold" : "unfold",
                surface: "merge_box",
              });
              setChecksUnfolded(!checksUnfolded);
            },
          },
          {
            title: "Reviews",
            detail: reviewsCell(detail.reviewers),
            onOpen: () => showComments("all"),
          },
          {
            title: "Comments",
            detail: commentsCell(detail),
            onOpen: () =>
              showComments(detail.unresolved_threads > 0 ? "unresolved" : "all"),
          },
        ]}
        unfolded={
          checksUnfolded ? (
            <PrCheckGroups detail={detail} surface="merge_box" />
          ) : undefined
        }
      />
      <PullRequestNarrowOnly>
        <PrSidebarChips
          detail={detail}
          activity={activity}
          actions={sidebarActions}
        />
      </PullRequestNarrowOnly>
      {props.description.editor || detail.body.trim() ? (
        <PullRequestDescriptionCard
          meta={describedBy(detail)}
          trailing={props.description.action}
          footer={
            <PrReactions
              reactions={detail.reactions}
              onToggle={
                hasControl && detail.node_id
                  ? (content, reacted) =>
                      props.onReact(detail.node_id ?? "", content, reacted)
                  : undefined
              }
            />
          }
        >
          {props.description.editor ??
            (detail.body_blocks.length > 0 ? (
            <PullRequestTextBlocks
              blocks={detail.body_blocks}
              renderMarkdown={renderPrMarkdown}
            />
            ) : (
              renderPrMarkdown(detail.body)
            ))}
        </PullRequestDescriptionCard>
      ) : (
        <div className={styles.emptyDescription}>
          <PullRequestEmptyLine>No description provided.</PullRequestEmptyLine>
          {props.description.action}
        </div>
      )}
      <div id={COMMENTS_ANCHOR} className={styles.commentsHeader}>
        <h2 className={styles.commentsTitle}>Comments</h2>
        <SegmentedControl
          aria-label="Filter comments"
          value={filter}
          onChange={pickFilter}
          options={TIMELINE_FILTERS}
        />
      </div>
      {hasControl && (
        <PullRequestComposer
          draft={props.draft}
          onDraftChange={props.onDraftChange}
          renderPreview={renderPrMarkdown}
          onComment={props.onPost}
          busy={props.busy}
          closeLabel={closeTitle(detail.url)}
          onClose={open ? props.onClose : undefined}
        />
      )}
      <PrTimeline
        detail={detail}
        entries={pullRequestTimeline(detail, filter, props.lastVisit)}
        canReact={hasControl}
        onReact={props.onReact}
        onQuote={(body) => {
          capture("web_pull_request_overview_used", { action: "quote_reply" });
          props.onQuote(body);
          requestAnimationFrame(() => scrollTo(COMMENTS_ANCHOR));
        }}
      />
    </>
  );

  return (
    <PullRequestOverviewLayout
      main={main}
      sidebar={
        <PrSidebar detail={detail} activity={activity} actions={sidebarActions} />
      }
    />
  );
}
