/** The Commits, Checks and Files tabs of a pull request. */

import type {
  RemotePullRequestDetail,
  RemoteViewedFile,
} from "@argus/remote-protocol";
import { useEffect, useMemo, useState } from "react";
import { checkTone, describeError, relativeTime } from "@argus/client-core";
import {
  Banner,
  Chip,
  CommitRow,
  FileDiffCard,
  gitIndexPath,
  Icons,
  parseDiff,
  ProgressBar,
  PullRequestCheckList,
  PullRequestEmptyLine,
  Spinner,
} from "@argus/peacock";
import {
  pullRequestDiff,
  pullRequestViewedFiles,
  setPullRequestFileViewed,
} from "../../../stores/pullRequestDetail";
import styles from "./PullRequestDetail.module.css";

function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

export function PrCommitsTab({ detail }: { detail: RemotePullRequestDetail }) {
  if (detail.commits.length === 0) {
    return <PullRequestEmptyLine>No commits listed.</PullRequestEmptyLine>;
  }

  return (
    <div className={styles.list}>
      {detail.commits.map((c) => (
        <CommitRow
          key={c.oid}
          subject={c.subject}
          hash={c.short_oid}
          author={c.author}
          age={relativeTime(c.date)}
          onClick={c.url ? () => openUrl(c.url) : undefined}
        />
      ))}
    </div>
  );
}

export function PrChecksTab({ detail }: { detail: RemotePullRequestDetail }) {
  return (
    <PullRequestCheckList
      onOpenUrl={openUrl}
      checks={detail.checks.map((c) => ({
        name: c.required ? `${c.name} (required)` : c.name,
        tone: checkTone(c.conclusion, c.status),
        description: c.conclusion ?? c.status,
        url: c.details_url,
      }))}
    />
  );
}

/** Every changed file, with GitHub's own Viewed marks as the computer's `gh` user. */
export function PrFilesTab({
  repo,
  number,
  hasControl,
  headSha,
}: {
  repo: string;
  number: number;
  hasControl: boolean;
  /** A new head reloads the diff and flips viewed files to changed. */
  headSha: string | null;
}) {
  const [diff, setDiff] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewed, setViewed] = useState<RemoteViewedFile[]>([]);
  const files = useMemo(() => (diff ? parseDiff(diff) : []), [diff]);

  useEffect(() => {
    let cancelled = false;
    pullRequestDiff(repo, number)
      .then((d) => !cancelled && setDiff(d))
      .catch((err: unknown) => !cancelled && setError(describeError(err)));
    pullRequestViewedFiles(repo, number)
      .then((v) => !cancelled && setViewed(v))
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [repo, number, headSha]);

  if (error) {
    return <Banner tone="error">{`Couldn't load the files — ${error}`}</Banner>;
  }
  if (diff === null) {
    return (
      <div className="aw-center">
        <Spinner />
      </div>
    );
  }
  if (files.length === 0) {
    return <PullRequestEmptyLine>No changed files.</PullRequestEmptyLine>;
  }
  const state = new Map(viewed.map((v) => [v.path, v.state]));
  const done = files.filter((f) => state.get(gitIndexPath(f)) === "viewed").length;

  return (
    <div className={styles.list}>
      <div className={styles.viewedLine}>
        <span className="aw-muted">
          {done} of {files.length} viewed
        </span>
        <ProgressBar
          size="xs"
          progress={done / files.length}
          aria-label="Files viewed"
        />
      </div>
      {files.map((f) => {
        const path = gitIndexPath(f);
        const mark = state.get(path);

        return (
          <FileDiffCard
            key={path}
            file={f}
            headerActions={
              <Chip
                interactive={hasControl}
                selected={mark === "viewed"}
                role="checkbox"
                aria-checked={mark === "viewed"}
                aria-disabled={!hasControl}
                tabIndex={hasControl ? 0 : -1}
                leading={<Icons.CheckIcon size={11} />}
                onClick={
                  hasControl
                    ? () =>
                        setPullRequestFileViewed(
                          repo,
                          number,
                          path,
                          mark !== "viewed",
                        )
                          .then(setViewed)
                          .catch((err: unknown) =>
                            setError(describeError(err)),
                          )
                    : undefined
                }
              >
                {mark === "changed" ? "Changed since viewed" : "Viewed"}
              </Chip>
            }
          />
        );
      })}
    </div>
  );
}
