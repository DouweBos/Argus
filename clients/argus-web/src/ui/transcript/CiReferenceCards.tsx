/**
 * Live GitHub Actions cards in chat: a run's card, and a pull request's checks
 * as the same job rows. The web has no Actions view, so runs, jobs and checks
 * open on GitHub (spec/components/actions-run-card.md).
 */

import {
  type CiRowsFold,
  ciProgressLabel,
  ciRowDetail,
  ciRowDuration,
  ciRowsFold,
  ciRunContext,
  ciRunElapsed,
  ciRunGitHubUrl,
  isCiActive,
} from "@argus/client-core";
import type { CiCardRow } from "@argus/remote-protocol";
import {
  CiChecks,
  type CiJobRowData,
  CiRunCard,
  CiUnavailableRow,
  ReferenceCardPlaceholder,
} from "@argus/peacock";
import type { ChecksCardParams, RunCardParams } from "../../stores/ciCards";
import { capture } from "../../telemetry/telemetry";
import { useChecksCard, useRunCard } from "./useCiCard";

export function openOnGitHub(url: string | null | undefined): void {
  if (url) {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function openCard(url: string | null | undefined): void {
  capture("web_reference_card_opened", { kind: "ci_run" });
  openOnGitHub(url);
}

function jobRows(
  rows: readonly CiCardRow[],
  now: number,
): CiJobRowData[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    duration: ciRowDuration(row, now),
    detail: ciRowDetail(row),
    onOpen: row.url ? () => openCard(row.url) : undefined,
  }));
}

/** A run's live card, linked from a message or watched by a tool call. */
export function CiRunReference({
  params,
  label,
}: {
  params: RunCardParams;
  /** The link's own text, for a run the card can't read. */
  label: string;
}) {
  const { ref, card, stale, now } = useRunCard(params);
  const run = card?.run;
  const url = ciRunGitHubUrl(card?.repo ?? params.repo, params.runId, run);

  const body = (() => {
    if (!card) {
      return <ReferenceCardPlaceholder kind="ciRun" />;
    }
    if (card.unavailable === "no_gh") {
      return (
        <CiUnavailableRow
          label={label}
          note="Sign in to gh to follow this run"
          onOpen={url ? () => openCard(url) : undefined}
        />
      );
    }
    if (!run) {
      return (
        <CiUnavailableRow
          muted
          label={label}
          note="Can't read this run"
          onOpen={url ? () => openCard(url) : undefined}
        />
      );
    }
    const fold = ciRowsFold(run.status, card.rows);
    const active = isCiActive(run.status);

    return (
      <CiRunCard
        context={ciRunContext(run)}
        elapsed={ciRunElapsed(run, now)}
        emptyNote={
          run.status === "queued" ? "Waiting for a runner" : undefined
        }
        number={run.number}
        progress={
          active
            ? {
                statuses: card.rows.map((r) => r.status),
                label: ciProgressLabel(card.rows),
              }
            : undefined
        }
        rows={jobRows(card.rows, now)}
        shown={fold.shown}
        stale={stale}
        status={run.status}
        summary={fold.summary}
        title={run.title}
        workflow={run.workflowName}
        onOpen={() => openCard(url)}
      />
    );
  })();

  return <div ref={ref}>{body}</div>;
}

/** How a pull request's checks fold: failing first, pending with the bar, and gone once all pass. */
function checksFold(rows: readonly CiCardRow[]): CiRowsFold | null {
  if (rows.some((r) => r.status === "failure")) {
    return ciRowsFold("failure", rows, "check");
  }

  return rows.some((r) => isCiActive(r.status))
    ? ciRowsFold("in_progress", rows, "check")
    : null;
}

/** A pull request's live checks, inside its reference card. */
export function PullRequestChecks({
  params,
}: {
  params: ChecksCardParams;
}) {
  const { ref, card, now } = useChecksCard(params);
  const rows = card?.rows ?? [];
  const fold = checksFold(rows);

  return (
    <div ref={ref}>
      {fold && (
        <CiChecks
          progress={
            rows.some((r) => isCiActive(r.status))
              ? {
                  statuses: rows.map((r) => r.status),
                  label: ciProgressLabel(rows, "check"),
                }
              : undefined
          }
          rows={jobRows(rows, now)}
          shown={fold.shown}
        />
      )}
    </div>
  );
}
