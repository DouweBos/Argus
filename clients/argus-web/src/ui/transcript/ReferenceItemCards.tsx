/** Reference cards for things outside the session lists: pull requests, Linear issues and automation runs. */

import {
  checksSummary,
  ciChecksFold,
  formatCost,
  formatRunDuration,
  formatTimestamp,
  issueCardData,
  pullRequestPath,
  reviewDecisionLabel,
} from "@argus/client-core";
import type { LinearIssue } from "@argus/remote-protocol";
import {
  IssueCard,
  type PullRequestStateKind,
  ReferenceCardPlaceholder,
  ReferenceGoneRow,
  ReferencePullRequestCard,
  RunHistoryRow,
  RunStatusBadge,
} from "@argus/peacock";
import { useEffect } from "react";
import { useAutomationsStore } from "../../stores/automations";
import {
  type ChecksCardParams,
  checksCardKey,
  useCiCardsStore,
} from "../../stores/ciCards";
import { loadIssue, useIssuesStore } from "../../stores/issues";
import { PullRequestChecks } from "./CiReferenceCards";
import { pullRequestKey, usePullRequestsStore } from "../../stores/pullRequests";
import {
  openReference,
  type ReferenceCardProps,
  useLoadOnce,
} from "./referenceLookup";

/** How often an open PR's card re-reads it while shown, as on the other platforms. */
const PULL_REQUEST_REFRESH_MS = 30_000;

const loadPullRequest = (key: string) => {
  const at = key.lastIndexOf("#");

  return usePullRequestsStore
    .getState()
    .loadDetail(key.slice(0, at), Number(key.slice(at + 1)), {
      background: true,
    });
};

/** A PR the app knows, by `owner/repo#12`; the list's entry until the detail lands. */
export function usePullRequest(repo: string, number: number) {
  const key = pullRequestKey(repo, number);
  const detail = usePullRequestsStore((s) => s.detailById[key]);
  const listed = usePullRequestsStore((s) =>
    s.pullRequests.find(
      (p) => p.number === number && p.repo.toLowerCase() === repo.toLowerCase(),
    ),
  );

  return { key, detail, listed };
}

/** `/pull-requests/:owner/:repo/:number?tab=checks`; a nested owner keeps its groups. */
function pullRequestChecksPath(slug: string, number: number): string {
  const parts = slug.split("/");

  return pullRequestPath({
    owner: parts.slice(0, -1).join("/"),
    repo: parts[parts.length - 1] ?? "",
    number,
    tab: "checks",
  });
}

function prState(pr: {
  isDraft: boolean;
  merged: boolean;
  state: string;
}): PullRequestStateKind {
  if (pr.merged) {
    return "merged";
  }
  if (pr.state === "CLOSED") {
    return "closed";
  }

  return pr.isDraft ? "draft" : "open";
}

export function PullRequestReference({
  reference,
  label,
  watched,
}: ReferenceCardProps<"pullRequest"> & {
  /** A tool call watching its checks: they show however they stand. */
  watched?: ChecksCardParams;
}) {
  const { key, detail, listed } = usePullRequest(
    reference.repo,
    reference.number,
  );
  // Always read once: a copy held from earlier may say draft long after it changed.
  const tried = useLoadOnce(true, key, loadPullRequest);
  const open = detail?.state.toUpperCase() === "OPEN" && !detail.merged;
  useEffect(() => {
    if (!open) {
      return;
    }
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadPullRequest(key);
      }
    }, PULL_REQUEST_REFRESH_MS);

    return () => clearInterval(id);
  }, [open, key]);
  const messageChecks: ChecksCardParams = {
    repo: reference.repo,
    number: reference.number,
    sessionId: null,
    source: "message",
  };
  const checksRows = useCiCardsStore(
    (s) => s.checks[checksCardKey(watched ?? messageChecks)]?.card?.rows,
  );

  if (!detail && !listed) {
    return tried ? (
      <ReferenceGoneRow kind="pullRequest" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="pullRequest" />
    );
  }
  const state = prState(
    detail
      ? { isDraft: detail.is_draft, merged: detail.merged, state: detail.state }
      : { isDraft: listed?.is_draft ?? false, merged: false, state: "OPEN" },
  );
  const checks = detail ? checksSummary(detail.checks) : null;
  const review = reviewDecisionLabel(listed?.review_decision);
  const liveChecks =
    watched ?? (checks && checks.tone !== "success" ? messageChecks : null);
  // With its check rows showing, the card opens straight onto the Checks tab.
  const checksShowing =
    !!liveChecks && !!checksRows && ciChecksFold(checksRows) !== null;

  return (
    <ReferencePullRequestCard
      checks={checks && { label: checks.title, tone: checks.tone }}
      number={reference.number}
      review={review}
      state={state}
      title={detail?.title ?? listed?.title ?? label}
      onOpen={() =>
        openReference(
          checksShowing
            ? { ...reference, path: pullRequestChecksPath(reference.repo, reference.number) }
            : reference,
        )
      }
    >
      {liveChecks && <PullRequestChecks params={liveChecks} />}
    </ReferencePullRequestCard>
  );
}

/** An issue the app holds, in full or from any list it was in. */
export function useIssue(identifier: string): LinearIssue | undefined {
  const detail = useIssuesStore((s) => s.details[identifier]);
  const listed = useIssuesStore((s) => {
    for (const list of Object.values(s.lists)) {
      const hit = list.data?.find((i) => i.identifier === identifier);
      if (hit) {
        return hit;
      }
    }

    return s.search.data?.find((i) => i.identifier === identifier);
  });

  return detail ?? listed;
}

export function IssueReference({
  reference,
  label,
}: ReferenceCardProps<"issue">) {
  const issue = useIssue(reference.identifier);
  const tried = useLoadOnce(!issue, reference.identifier, loadIssue);

  if (!issue) {
    return tried ? (
      <ReferenceGoneRow kind="issue" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="issue" />
    );
  }

  return (
    <IssueCard
      {...issueCardData(issue, false)}
      footnote={undefined}
      onClick={() => openReference(reference)}
    />
  );
}

const loadRun = (runId: string) =>
  useAutomationsStore.getState().loadRun(runId);

export function RunReference({ reference, label }: ReferenceCardProps<"run">) {
  const { runId } = reference;
  const detail = useAutomationsStore((s) => s.detailByRun[runId]?.run);
  const listed = useAutomationsStore((s) => s.runs.find((r) => r.id === runId));
  const run = listed ?? detail;
  const tried = useLoadOnce(!run, runId, loadRun);

  if (!run) {
    return tried ? (
      <ReferenceGoneRow kind="run" label={label} />
    ) : (
      <ReferenceCardPlaceholder kind="run" />
    );
  }

  return (
    <RunHistoryRow
      cost={formatCost(run.cost_usd)}
      duration={formatRunDuration(run)}
      name={run.automation_name}
      startedAt={formatTimestamp(run.started_at)}
      status={<RunStatusBadge status={run.status} />}
      triggerReason={run.report_preview ?? run.trigger_reason}
      variant="card"
      onClick={() => openReference(reference)}
    />
  );
}
