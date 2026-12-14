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
  codeHostName,
  describeError,
  parseEntityLink,
  parsePrMergeStrategy,
  PR_MERGE_STRATEGIES,
  PR_MERGE_STRATEGY_KEY,
  type PrMergeStrategy,
  prMergeStrategyLabel,
  prStateLabel,
  pullRequestWindowTitle,
  quoteReply,
  relativeTime,
  sizeBarSegments,
  type VerdictAction,
} from "@argus/client-core";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Icons,
  MergeSplitButton,
  PullRequestTabs,
  PullRequestTitleHeader,
  Spinner,
} from "@argus/peacock";
import { appNavigate } from "../../../routing/router";
import { screenFromPath } from "../../../routing/screens";
import { useConnectionStore } from "../../../stores/connection";
import {
  closePullRequest,
  deletePullRequestBranch,
  markPullRequestReady,
  markPullRequestVisited,
  reopenPullRequest,
  resolvePullRequestConflicts,
  togglePullRequestReaction,
} from "../../../stores/pullRequestDetail";
import { pullRequestKey, usePullRequestsStore } from "../../../stores/pullRequests";
import { capture } from "../../../telemetry/telemetry";
import { useLiveRefresh } from "../../useLiveRefresh";
import { type PrConfirm, confirmCopy } from "./confirmations";
import { editDescriptionAction } from "./editDescription";
import { PrGuideTab } from "./PrGuideTab";
import { PrOverviewTab } from "./PrOverviewTab";
import { PrChecksTab, PrCommitsTab, PrFilesTab } from "./PrTabs";
import { copyText } from "./prParts";
import styles from "./PullRequestDetail.module.css";

type Tab = "checks" | "commits" | "files" | "guide" | "overview";

function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

function rememberedStrategy(): PrMergeStrategy {
  try {
    return parsePrMergeStrategy(localStorage.getItem(PR_MERGE_STRATEGY_KEY));
  } catch {
    return "squash";
  }
}

/** Another PR or an issue: in Argus when it has a screen, on the code host otherwise. */
function openLink(argusUrl: string | null, url: string): void {
  const link = argusUrl ? parseEntityLink(argusUrl) : null;
  if (link) {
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
}: {
  owner: string;
  repo: string;
  number: number;
  guide: boolean;
}) {
  const slug = `${owner}/${repo}`;
  const key = pullRequestKey(slug, number);
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const detail = usePullRequestsStore((s) => s.detailById[key]);
  const error = usePullRequestsStore((s) => s.detailErrorById[key]);
  const [localTab, setLocalTab] = useState<Exclude<Tab, "guide">>("overview");
  const tab: Tab = guide ? "guide" : localTab;
  const [lastVisit, setLastVisit] = useState<string | null | undefined>();
  const [draft, setDraft] = useState("");
  const [strategy, setStrategy] = useState<PrMergeStrategy>(rememberedStrategy);
  const [confirming, setConfirming] = useState<PrConfirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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
  const host = codeHostName(detail.url);

  const run = async (write: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await write();
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const pickTab = (next: Tab) => {
    capture("web_pull_request_tab_opened", { tab: next });
    if (next === "guide") {
      appNavigate({ name: "pullRequest", owner, repo, number, guide: true });

      return;
    }
    setLocalTab(next);
    if (guide) {
      appNavigate({ name: "pullRequest", owner, repo, number });
    }
  };

  const onVerdict = (action: VerdictAction) => {
    switch (action) {
      case "merge":
        setConfirming({ kind: "merge", strategy });
        break;
      case "view_checks":
        pickTab("checks");
        break;
      case "ready_for_review":
        setConfirming({ kind: "ready" });
        break;
      case "delete_branch":
        setConfirming({ kind: "delete_branch" });
        break;
      case "reopen":
        setConfirming({ kind: "reopen" });
        break;
      case "resolve_in_session":
        void run(async () => {
          const sessionId = await resolvePullRequestConflicts(slug, number);
          appNavigate({ name: "session", sessionId });
        });
        break;
    }
  };

  const perform = async (c: PrConfirm) => {
    switch (c.kind) {
      case "comment":
        await usePullRequestsStore.getState().comment(slug, number, c.body);
        setDraft("");
        return;
      case "merge":
        await usePullRequestsStore.getState().merge(slug, number, c.strategy);
        return;
      case "ready":
        return markPullRequestReady(slug, number);
      case "reopen":
        return reopenPullRequest(slug, number);
      case "close":
        return closePullRequest(slug, number);
      case "delete_branch":
        return deletePullRequestBranch(slug, number);
    }
  };

  const pickStrategy = (next: PrMergeStrategy) => {
    setStrategy(next);
    try {
      localStorage.setItem(PR_MERGE_STRATEGY_KEY, next);
    } catch {
      // Private mode: remembered for this screen only.
    }
  };

  const copy = confirming ? confirmCopy(confirming, detail) : null;
  // Resolving needs the repo on the computer to start a session in.
  const canResolve = !!detail.repo_root;

  return (
    <div className={styles.screen}>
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
            onClick={() => openUrl(detail.url)}
          >
            <Icons.WebIcon size={14} />
          </Button>
        }
      />
      {actionError && (
        <Banner tone="error" onDismiss={() => setActionError(null)}>
          {actionError}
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
          onVerdict={(action) =>
            action !== "resolve_in_session" || canResolve
              ? onVerdict(action)
              : setActionError(
                  "Resolving needs this repository open as a project on the computer.",
                )
          }
          mergeAction={
            open && hasControl ? (
              <MergeSplitButton
                strategy={strategy}
                options={PR_MERGE_STRATEGIES.map((s) => ({
                  value: s,
                  label: prMergeStrategyLabel(s),
                }))}
                onStrategyChange={pickStrategy}
                onMerge={() => onVerdict("merge")}
                merging={busy}
              />
            ) : undefined
          }
          onOpenChecks={() => pickTab("checks")}
          onReact={(subjectId, content, reacted) =>
            void run(() =>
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
          onMarkReady={
            hasControl && open && detail.is_draft
              ? () => setConfirming({ kind: "ready" })
              : undefined
          }
          onClose={hasControl && open ? () => setConfirming({ kind: "close" }) : undefined}
          descriptionAction={editDescriptionAction(detail, hasControl)}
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
            const c = confirming;
            setConfirming(null);
            void run(() => perform(c));
          }}
        >
          {copy.body}
          {confirming.kind === "merge" &&
            summary &&
            summary.tone !== "success" &&
            " Checks aren't green yet."}
        </ConfirmDialog>
      )}
    </div>
  );
}
