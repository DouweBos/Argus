/**
 * The pull request screen's writes: what to confirm, running a write with
 * busy and error state, the merge strategy, and starting a session on it.
 */

import type { RemotePullRequestDetail } from "@argus/remote-protocol";
import { useState } from "react";
import {
  describeError,
  parsePrMergeStrategy,
  PR_MERGE_STRATEGY_KEY,
  type PrMergeStrategy,
  type VerdictAction,
} from "@argus/client-core";
import { appNavigate } from "../../../routing/router";
import {
  closePullRequest,
  deletePullRequestBranch,
  markPullRequestReady,
  reopenPullRequest,
  resolvePullRequestConflicts,
  sessionOnHead,
} from "../../../stores/pullRequestDetail";
import { usePullRequestsStore } from "../../../stores/pullRequests";
import type { PrConfirm } from "./confirmations";

function rememberedStrategy(): PrMergeStrategy {
  try {
    return parsePrMergeStrategy(localStorage.getItem(PR_MERGE_STRATEGY_KEY));
  } catch {
    return "squash";
  }
}

const NEEDS_PROJECT =
  "This needs the repository open as a project on the computer.";

export function usePullRequestActions(
  slug: string,
  number: number,
  onViewChecks: () => void,
  onCommented: () => void,
) {
  const [strategy, setStrategy] = useState<PrMergeStrategy>(rememberedStrategy);
  const [confirming, setConfirming] = useState<PrConfirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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

  const openSession = (start: () => Promise<string | null>) =>
    void run(async () => {
      const sessionId = await start();
      if (!sessionId) {
        throw new Error(NEEDS_PROJECT);
      }
      appNavigate({ name: "session", sessionId });
    });

  const onVerdict = (action: VerdictAction, detail: RemotePullRequestDetail) => {
    switch (action) {
      case "merge":
        setConfirming({ kind: "merge", strategy });
        break;
      case "view_checks":
        onViewChecks();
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
        if (!detail.repo_root) {
          setActionError(NEEDS_PROJECT);
          break;
        }
        openSession(() => resolvePullRequestConflicts(slug, number));
        break;
    }
  };

  const perform = async (c: PrConfirm) => {
    switch (c.kind) {
      case "comment":
        await usePullRequestsStore.getState().comment(slug, number, c.body);
        onCommented();
        return;
      case "merge":
        await usePullRequestsStore
          .getState()
          .merge(slug, number, c.strategy, c.bypass === true);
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

  return {
    strategy,
    pickStrategy,
    onBypass: () => setConfirming({ kind: "merge", strategy, bypass: true }),
    confirming,
    setConfirming,
    confirm: () => {
      const c = confirming;
      setConfirming(null);
      if (c) {
        void run(() => perform(c));
      }
    },
    busy,
    actionError,
    clearError: () => setActionError(null),
    run,
    onVerdict,
    checkOut: (detail: RemotePullRequestDetail) =>
      openSession(() => sessionOnHead(detail)),
  };
}
