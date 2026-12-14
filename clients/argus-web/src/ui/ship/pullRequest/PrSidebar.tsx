/**
 * The Overview's side column, and the same facts as one row of chips under the
 * merge box when the window is narrow.
 */

import type {
  RemotePullRequestDetail,
  RemotePullRequestLink,
  RemotePullRequestLinkedIssue,
} from "@argus/remote-protocol";
import { closeTitle, reviewsCell } from "@argus/client-core";
import {
  Button,
  Chip,
  Icons,
  PullRequestAvatarStack,
  PullRequestChipRow,
  PullRequestLifecycleActions,
  PullRequestLinkRow,
  PullRequestPersonRow,
  PullRequestReviewerMark,
  PullRequestSidebarSection,
  PullRequestState,
  type PullRequestStateKind,
} from "@argus/peacock";

export interface PrSidebarActions {
  showNew: () => void;
  openPullRequest: (link: RemotePullRequestLink) => void;
  openIssue: (issue: RemotePullRequestLinkedIssue) => void;
  copyBranch: () => void;
  /** Absent without a project for the repo, control, or an open PR. */
  checkOut?: () => void;
  markReady?: () => void;
  close?: () => void;
}

function stateKind(link: RemotePullRequestLink): PullRequestStateKind {
  if (link.state === "MERGED") {
    return "merged";
  }
  if (link.state === "CLOSED") {
    return "closed";
  }

  return link.is_draft ? "draft" : "open";
}

function people(list: { login: string; avatar_url: string | null }[]) {
  return list.map((p) => ({ login: p.login, avatarUrl: p.avatar_url }));
}

export function PrSidebar({
  detail,
  activity,
  actions,
}: {
  detail: RemotePullRequestDetail;
  activity: string;
  actions: PrSidebarActions;
}) {
  const quiet = !detail.last_visited_at || activity.startsWith("No");
  const stack = (title: string, links: RemotePullRequestLink[]) => (
    <PullRequestSidebarSection title={title} empty={links.length === 0}>
      {links.map((link) => (
        <PullRequestLinkRow
          key={`${link.repo}#${link.number}`}
          icon={<PullRequestState number={link.number} state={stateKind(link)} />}
          label={`#${link.number}`}
          title={link.title}
          onOpen={() => actions.openPullRequest(link)}
        />
      ))}
    </PullRequestSidebarSection>
  );

  return (
    <>
      <PullRequestSidebarSection title="Activity">
        {quiet ? (
          <span className="aw-muted">{activity}</span>
        ) : (
          <Button variant="ghost" size="sm" onClick={actions.showNew}>
            {activity}
          </Button>
        )}
      </PullRequestSidebarSection>
      <PullRequestSidebarSection
        title="Reviewers"
        empty={detail.reviewers.length === 0}
      >
        {detail.reviewers.map((r) => (
          <PullRequestPersonRow
            key={r.login}
            login={r.login}
            avatarUrl={r.avatar_url}
            trailing={<PullRequestReviewerMark state={r.state} />}
          />
        ))}
      </PullRequestSidebarSection>
      <PullRequestSidebarSection
        title="Assignees"
        empty={detail.assignees.length === 0}
      >
        {detail.assignees.map((p) => (
          <PullRequestPersonRow
            key={p.login}
            login={p.login}
            avatarUrl={p.avatar_url}
          />
        ))}
      </PullRequestSidebarSection>
      <PullRequestSidebarSection title="Labels" empty={detail.labels.length === 0}>
        <PullRequestChipRow>
          {detail.labels.map((label) => (
            <Chip key={label} muted>
              {label}
            </Chip>
          ))}
        </PullRequestChipRow>
      </PullRequestSidebarSection>
      <PullRequestSidebarSection
        title="Linked issues"
        empty={detail.linked_issues.length === 0}
      >
        {detail.linked_issues.map((issue) => (
          <PullRequestLinkRow
            key={issue.identifier}
            icon={
              issue.source === "linear" ? (
                <Icons.LinearIcon size={12} />
              ) : (
                <Icons.BugIcon size={12} />
              )
            }
            label={issue.identifier}
            title={issue.title}
            onOpen={() => actions.openIssue(issue)}
          />
        ))}
      </PullRequestSidebarSection>
      {stack("Stacked on", detail.stacked_on)}
      {stack("Stacked by", detail.stacked_by)}
      <PullRequestSidebarSection title="Branch">
        <PullRequestChipRow>
          <Chip
            mono
            interactive
            role="button"
            tabIndex={0}
            title="Copy branch name"
            leading={<Icons.CopyIcon size={11} />}
            onClick={actions.copyBranch}
          >
            {detail.head_ref}
          </Chip>
        </PullRequestChipRow>
        {actions.checkOut && (
          <Button variant="ghost" size="sm" onClick={actions.checkOut}>
            Check out in a session
          </Button>
        )}
      </PullRequestSidebarSection>
      <PullRequestSidebarSection
        title="Participants"
        empty={detail.participants.length === 0}
      >
        <PullRequestAvatarStack people={people(detail.participants)} />
      </PullRequestSidebarSection>
      <PullRequestLifecycleActions
        closeLabel={closeTitle(detail.url)}
        onMarkReady={actions.markReady}
        onClose={actions.close}
      />
    </>
  );
}

/** The sidebar folded into chips, for a window under 900px. */
export function PrSidebarChips({
  detail,
  activity,
  actions,
}: {
  detail: RemotePullRequestDetail;
  activity: string;
  actions: PrSidebarActions;
}) {
  return (
    <PullRequestChipRow>
      <Chip
        leading={<Icons.ClockIcon size={11} />}
        interactive={!!detail.last_visited_at}
        onClick={detail.last_visited_at ? actions.showNew : undefined}
      >
        {activity}
      </Chip>
      <Chip leading={<Icons.GuestsIcon size={11} />}>
        {reviewsCell(detail.reviewers)}
      </Chip>
      {detail.assignees.length > 0 && (
        <Chip leading={<Icons.PersonIcon size={11} />}>
          {detail.assignees.map((a) => a.login).join(", ")}
        </Chip>
      )}
      {detail.labels.map((label) => (
        <Chip key={label} leading={<Icons.TagIcon size={11} />}>
          {label}
        </Chip>
      ))}
      {detail.linked_issues.map((issue) => (
        <Chip
          key={issue.identifier}
          interactive
          onClick={() => actions.openIssue(issue)}
        >
          {issue.identifier}
        </Chip>
      ))}
      {detail.stacked_on.map((link) => (
        <Chip
          key={`on${link.number}`}
          interactive
          onClick={() => actions.openPullRequest(link)}
        >
          On #{link.number}
        </Chip>
      ))}
      {detail.stacked_by.map((link) => (
        <Chip
          key={`by${link.number}`}
          interactive
          onClick={() => actions.openPullRequest(link)}
        >
          Under #{link.number}
        </Chip>
      ))}
      <Chip
        mono
        interactive
        title="Copy branch name"
        leading={<Icons.BranchIcon size={11} />}
        onClick={actions.copyBranch}
      >
        {detail.head_ref}
      </Chip>
      {actions.checkOut && (
        <Chip
          interactive
          leading={<Icons.TerminalIcon size={11} />}
          onClick={actions.checkOut}
        >
          Check out in a session
        </Chip>
      )}
      {detail.participants.length > 0 && (
        <Chip leading={<Icons.GuestsIcon size={11} />}>
          {detail.participants.length} participants
        </Chip>
      )}
    </PullRequestChipRow>
  );
}
