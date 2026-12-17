/** What each confirmed write on a pull request's screen asks, naming the code host. */

import {
  closeTitle,
  codeHostName,
  type PrMergeStrategy,
  prMergeStrategyLabel,
  pullRequestRefLabel,
} from "@argus/client-core";

export type PrConfirm =
  | { kind: "close" }
  | { kind: "comment"; body: string }
  | { kind: "delete_branch" }
  | { kind: "description" }
  | { kind: "merge"; strategy: PrMergeStrategy; bypass?: boolean }
  | { kind: "ready" }
  | { kind: "reopen" };

export interface PrConfirmCopy {
  title: string;
  body: string;
  confirm: string;
  destructive: boolean;
}

export function confirmCopy(
  confirm: PrConfirm,
  pr: { number: number; url: string; repo: string; head_ref: string },
): PrConfirmCopy {
  const host = codeHostName(pr.url);
  const ref = pullRequestRefLabel(pr.number, pr.url);
  switch (confirm.kind) {
    case "comment":
      return {
        title: `Post this comment on ${host}?`,
        body: `It's posted as you, on ${pr.repo} ${ref}.`,
        confirm: "Comment",
        destructive: false,
      };
    case "description":
      return {
        title: `Save the description on ${host}?`,
        body: `It replaces the description of ${pr.repo} ${ref}, as you.`,
        confirm: "Save",
        destructive: false,
      };
    case "merge":
      if (confirm.bypass) {
        return {
          title: `Bypass rules and merge ${ref}?`,
          body: `Required checks and reviews are skipped on ${host}. ${prMergeStrategyLabel(confirm.strategy)}; this can't be undone from here.`,
          confirm: prMergeStrategyLabel(confirm.strategy),
          destructive: true,
        };
      }
      return {
        title: `Merge ${ref}?`,
        body: `${prMergeStrategyLabel(confirm.strategy)} on ${host}. This can't be undone from here.`,
        confirm: prMergeStrategyLabel(confirm.strategy),
        destructive: false,
      };
    case "ready":
      return {
        title: `Mark ${ref} ready for review?`,
        body: `Reviewers are notified on ${host}.`,
        confirm: "Ready for review",
        destructive: false,
      };
    case "reopen":
      return {
        title: `Reopen ${ref}?`,
        body: `It opens again on ${host}.`,
        confirm: "Reopen",
        destructive: false,
      };
    case "close":
      return {
        title: `Close ${ref}?`,
        body: `It's closed on ${host} without merging. It can be reopened there.`,
        confirm: closeTitle(pr.url),
        destructive: true,
      };
    case "delete_branch":
      return {
        title: `Delete ${pr.head_ref}?`,
        body: `The branch is deleted on ${host}. It can be restored there.`,
        confirm: "Delete branch",
        destructive: true,
      };
  }
}
