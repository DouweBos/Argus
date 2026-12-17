/**
 * A pull request's checks, grouped as GitHub's merge box groups them, for the
 * unfolded Checks cell and the Checks tab. Live rows come from the shared,
 * polled `actions.checks_card` read; until it lands (or on GitLab) the
 * detail's own checks stand in. The web has no Actions view, so an Actions
 * check opens its job on GitHub.
 */

import type {
  CheckConclusion,
  CheckStatus,
  CiCardRow,
  PullRequestCheck,
  RemotePullRequestCheck,
  RemotePullRequestDetail,
} from "@argus/remote-protocol";
import { useMemo } from "react";
import {
  isGitLabUrl,
  prCheckDetail,
  prCheckGroups,
  prCheckRequired,
  prCheckRowsOf,
  prCheckTarget,
  prCheckTitle,
  requiredCheckNames,
} from "@argus/client-core";
import {
  type PullRequestCheckGroupData,
  PullRequestCheckGroups,
} from "@argus/peacock";
import { capture } from "../../../telemetry/telemetry";
import { useChecksCard } from "../../transcript/useCiCard";

export type PrChecksSurface = "checks_tab" | "merge_box";

const CONCLUSIONS: readonly CheckConclusion[] = [
  "action_required",
  "cancelled",
  "failure",
  "neutral",
  "skipped",
  "stale",
  "startup_failure",
  "success",
  "timed_out",
];
const STATUSES: readonly CheckStatus[] = [
  "completed",
  "in_progress",
  "pending",
  "queued",
  "requested",
  "waiting",
];

function oneOf<T extends string>(
  values: readonly T[],
  raw: string | null,
): T | null {
  const v = raw?.toLowerCase();

  return values.find((x) => x === v) ?? null;
}

/** The phone's check shape as client-core's, which the grouping reads. */
export function prChecksOf(
  checks: readonly RemotePullRequestCheck[],
): PullRequestCheck[] {
  return checks.map((c) => ({
    name: c.name,
    conclusion: oneOf(CONCLUSIONS, c.conclusion),
    status: oneOf(STATUSES, c.status),
    detailsUrl: c.details_url,
    description: null,
    isRequired: c.required,
  }));
}

/** Where a check opens on the web: an Actions job on GitHub, anything else its details page. */
export function prCheckWebUrl(row: CiCardRow, repo: string): string | null {
  const target = prCheckTarget(row);
  if (!target) {
    return null;
  }
  if (target.kind === "web") {
    return target.url;
  }
  if (target.jobId !== null) {
    return `https://github.com/${repo}/actions/runs/${target.runId}/job/${target.jobId}`;
  }

  return row.url && /^https?:\/\//i.test(row.url)
    ? row.url
    : `https://github.com/${repo}/actions/runs/${target.runId}`;
}

function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Grouped rows for the Peacock list, each opening on GitHub or its details page. */
export function prCheckGroupsView(
  rows: readonly CiCardRow[],
  required: ReadonlySet<string>,
  repo: string,
  surface: PrChecksSurface,
  now: number,
): PullRequestCheckGroupData[] {
  return prCheckGroups(rows).map((group) => ({
    ...group,
    rows: group.rows.map((row) => {
      const url = prCheckWebUrl(row, repo);
      const isRun = row.runId !== null;

      return {
        id: row.id,
        status: row.status,
        title: prCheckTitle(row),
        detail: prCheckDetail(row, now),
        required: prCheckRequired(row, required),
        onOpen: url
          ? () => {
              capture("web_pull_request_checks_used", {
                action: isRun ? "open_run" : "open_details",
                surface,
              });
              openUrl(url);
            }
          : undefined,
      };
    }),
  }));
}

interface PrCheckGroupsProps {
  detail: RemotePullRequestDetail;
  surface: PrChecksSurface;
}

function CheckGroupsList({
  detail,
  surface,
  liveRows,
  now,
}: PrCheckGroupsProps & { liveRows: readonly CiCardRow[]; now: number }) {
  const checks = useMemo(() => prChecksOf(detail.checks), [detail.checks]);
  const rows = liveRows.length > 0 ? liveRows : prCheckRowsOf(checks);

  return (
    <PullRequestCheckGroups
      groups={prCheckGroupsView(
        rows,
        requiredCheckNames(checks),
        detail.repo,
        surface,
        now,
      )}
      capped={surface === "merge_box"}
      framed={surface === "checks_tab"}
    />
  );
}

/** GitHub: the live, polled read, every 10 s while a check is pending and the list is on screen. */
function LiveCheckGroups(props: PrCheckGroupsProps) {
  const live = useChecksCard({
    repo: props.detail.repo,
    number: props.detail.number,
    sessionId: null,
    source: "pull_request",
  });

  return (
    <div ref={live.ref}>
      <CheckGroupsList
        {...props}
        liveRows={live.card?.unavailable === null ? live.card.rows : []}
        now={live.now}
      />
    </div>
  );
}

export function PrCheckGroups(props: PrCheckGroupsProps) {
  // GitLab has no Actions read: its own checks are all there is.
  return isGitLabUrl(props.detail.url) ? (
    <CheckGroupsList {...props} liveRows={[]} now={Date.now()} />
  ) : (
    <LiveCheckGroups {...props} />
  );
}
