/**
 * `/pull-requests/:owner/:repo/:number[/guide]`: one pull request — the
 * Overview (merge box, description, comments, sidebar), its guide, commits,
 * checks and files. Writes need `control` and are confirmed naming the host.
 */

import type {
  RemotePullRequestLink,
  RemotePullRequestLinkedIssue,
} from "@argus/remote-protocol";
import { useCallback, useEffect, useState } from "react";
import {
  checksSummary,
  parseEntityLink,
  PR_MERGE_STRATEGIES,
  prMergeStrategyLabel,
  type PullRequestTab,
  pullRequestWindowTitle,
  quoteReply,
} from "@argus/client-core";
import {
  Banner,
  ConfirmDialog,
  EmptyState,
  Icons,
  MergeSplitButton,
  PullRequestTabs,
  Spinner,
} from "@argus/peacock";
import { appNavigate } from "../../../routing/router";
import { screenFromPath } from "../../../routing/screens";
import { useConnectionStore } from "../../../stores/connection";
import {
  markPullRequestVisited,
  togglePullRequestReaction,
} from "../../../stores/pullRequestDetail";
import { pullRequestKey, usePullRequestsStore } from "../../../stores/pullRequests";
import { capture } from "../../../telemetry/telemetry";
import { useLiveRefresh } from "../../useLiveRefresh";
import { confirmCopy } from "./confirmations";
import { useDescriptionEditor } from "./editDescription";
import { PrGuideTab } from "./PrGuideTab";
import { PrHeader } from "./PrHeader";
import { PrOverviewTab } from "./PrOverviewTab";
import { PrChecksTab, PrCommitsTab, PrFilesTab } from "./PrTabs";
import { copyText } from "./prParts";
import styles from "./PullRequestDetail.module.css";
import { usePullRequestActions } from "./usePullRequestActions";

type Tab = "checks" | "commits" | "files" | "guide" | "overview";

function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Another PR or an issue: in Argus when it has a screen, on the code host otherwise. */
function openLink(argusUrl: string | null, url: string): void {
  const link = argusUrl ? parseEntityLink(argusUrl) : null;
  if (link && link.kind !== "externalIssue") {
    appNavigate(screenFromPath(link.path));
  } else {
    openUrl(url);
  }
}

export function PullRequestScreen({
  owner,
  repo,
  number,
  guide,
  tab: routeTab,
}: {
  owner: string;
  repo: string;
  number: number;
  guide: boolean;
  /** `?tab=`; null is the Overview. */
  tab: PullRequestTab | null;
}) {
  const slug = `${owner}/${repo}`;
  const key = pullRequestKey(slug, number);
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const detail = usePullRequestsStore((s) => s.detailById[key]);
  const error = usePullRequestsStore((s) => s.detailErrorById[key]);
  const tab: Tab = guide ? "guide" : (routeTab ?? "overview");
  const [lastVisit, setLastVisit] = useState<string | null | undefined>();
  const [draft, setDraft] = useState("");
  const pickTab = (next: Tab) => {
    capture("web_pull_request_tab_opened", { tab: next });
    if (next === tab) {
      return;
    }
    appNavigate({
      name: "pullRequest",
      owner,
      repo,
      number,
      ...(next === "guide" ? { guide: true } : {}),
      ...(next === "guide" || next === "overview" ? {} : { tab: next }),
    });
  };
  const actions = usePullRequestActions(
    slug,
    number,
    () => pickTab("checks"),
    () => setDraft(""),
  );
  const { busy, confirming, setConfirming } = actions;
  const description = useDescriptionEditor(detail, hasControl, () =>
    setConfirming({ kind: "description" }),
  );

  const refresh = useCallback(() => {
    void usePullRequestsStore
      .getState()
      .loadDetail(slug, number, { background: true });
  }, [slug, number]);
  useLiveRefresh(ready, refresh, 30_000);

  // The previous visit, pinned on the first read so a refresh doesn't move the New divider.
  useEffect(() => {
    if (detail && lastVisit === undefined) {
      setLastVisit(detail.last_visited_at);
      markPullRequestVisited(slug, number);
    }
  }, [detail, lastVisit, slug, number]);

  const url = detail?.url;
  useEffect(() => {
    const previous = document.title;
    document.title = pullRequestWindowTitle(repo, number, url);

    return () => {
      document.title = previous;
    };
  }, [repo, number, url]);

  if (!detail) {
    return error ? (
      <EmptyState
        icon={<Icons.WarningIcon size={22} />}
        title="Couldn't read that pull request"
        body={error}
      />
    ) : (
      <div className="aw-center">
        <Spinner />
        <span className="aw-muted">Reading the pull request</span>
      </div>
    );
  }

  const open = !detail.merged && detail.state === "OPEN";
  const summary = checksSummary(detail.checks);

  const copy = confirming ? confirmCopy(confirming, detail) : null;

  return (
    <div className={styles.screen}>
      <PrHeader detail={detail} />
      {actions.actionError && (
        <Banner tone="error" onDismiss={actions.clearError}>
          {actions.actionError}
        </Banner>
      )}
      {error && <Banner tone="warning">{error}</Banner>}

      <PullRequestTabs<Tab>
        value={tab}
        onChange={pickTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "guide", label: "Guide" },
          { id: "commits", label: `Commits (${detail.commits.length})` },
          {
            id: "checks",
            label: summary
              ? `Checks (${summary.passed}/${summary.total})`
              : "Checks",
          },
          { id: "files", label: `Files (${detail.changed_files})` },
        ]}
      />

      {tab === "overview" && (
        <PrOverviewTab
          detail={detail}
          lastVisit={lastVisit ?? null}
          hasControl={hasControl}
          busy={busy}
          draft={draft}
          onDraftChange={setDraft}
          onPost={() => setConfirming({ kind: "comment", body: draft.trim() })}
          onVerdict={(action) => actions.onVerdict(action, detail)}
          onBypass={actions.onBypass}
          mergeAction={
            open && hasControl ? (
              <MergeSplitButton
                strategy={actions.strategy}
                options={PR_MERGE_STRATEGIES.map((s) => ({
                  value: s,
                  label: prMergeStrategyLabel(s),
                }))}
                onStrategyChange={actions.pickStrategy}
                onMerge={() => actions.onVerdict("merge", detail)}
                merging={busy}
              />
            ) : undefined
          }
          onOpenChecks={() => pickTab("checks")}
          onReact={(subjectId, content, reacted) =>
            void actions.run(() =>
              togglePullRequestReaction(slug, number, subjectId, content, reacted),
            )
          }
          onQuote={(body) => setDraft((d) => quoteReply(d, body))}
          onOpenPullRequest={(link: RemotePullRequestLink) =>
            openLink(`argus://pull-requests/${link.repo}/${link.number}`, link.url)
          }
          onOpenIssue={(issue: RemotePullRequestLinkedIssue) =>
            openLink(issue.argus_url, issue.url)
          }
          onCopyBranch={() => {
            copyText(detail.head_ref);
            capture("web_pull_request_overview_used", { action: "copy_branch" });
          }}
          onCheckOut={
            hasControl && open && detail.repo_root
              ? () => actions.checkOut(detail)
              : undefined
          }
          onMarkReady={
            hasControl && open && detail.is_draft
              ? () => setConfirming({ kind: "ready" })
              : undefined
          }
          onClose={hasControl && open ? () => setConfirming({ kind: "close" }) : undefined}
          description={description}
        />
      )}
      {tab === "guide" && (
        <PrGuideTab
          repo={slug}
          number={number}
          headSha={detail.head_sha}
          hasControl={hasControl}
        />
      )}
      {tab === "commits" && <PrCommitsTab detail={detail} />}
      {tab === "checks" && <PrChecksTab detail={detail} />}
      {tab === "files" && (
        <PrFilesTab
          repo={slug}
          number={number}
          hasControl={hasControl}
          headSha={detail.head_sha}
        />
      )}

      {confirming && copy && (
        <ConfirmDialog
          title={copy.title}
          titleId="aw-pr-confirm"
          confirmLabel={copy.confirm}
          destructive={copy.destructive}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            if (confirming.kind === "description") {
              setConfirming(null);
              description.save();
            } else {
              actions.confirm();
            }
          }}
        >
          {copy.body}
          {confirming.kind === "merge" &&
            !confirming.bypass &&
            summary &&
            summary.tone !== "success" &&
            " Checks aren't green yet."}
        </ConfirmDialog>
      )}
    </div>
  );
}
