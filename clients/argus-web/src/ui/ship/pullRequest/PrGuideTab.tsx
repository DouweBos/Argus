/**
 * The Guide tab: an agent-written tour of the pull request's diff, stop by
 * stop, with what to look at closely. Written on the computer; this reads it,
 * starts one, and follows it while it's being written.
 */

import type { RemoteReviewGuideState } from "@argus/remote-protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { describeError, type ReviewDraft } from "@argus/client-core";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  Icons,
  parseDiff,
  PullRequestReviewBar,
  Spinner,
} from "@argus/peacock";
import {
  generatePullRequestGuide,
  pullRequestGuide,
} from "../../../stores/pullRequestDetail";
import { type DraftAt, PrGuideStop } from "./PrGuideStop";
import { PrReviewDialog } from "./PrReviewDialog";
import { renderPrMarkdown } from "./prParts";
import styles from "./PullRequestDetail.module.css";

const POLL_MS = 3000;

export function PrGuideTab({
  repo,
  number,
  headSha,
  hasControl,
}: {
  repo: string;
  number: number;
  headSha: string | null;
  hasControl: boolean;
}) {
  const [state, setState] = useState<RemoteReviewGuideState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  const [composing, setComposing] = useState<DraftAt | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [posted, setPosted] = useState(false);
  const patch = state?.patch ?? null;
  const files = useMemo(() => (patch ? parseDiff(patch) : []), [patch]);

  const read = useCallback(() => {
    pullRequestGuide(repo, number, headSha)
      .then((s) => {
        setState(s);
        setError(null);
      })
      .catch((err: unknown) => setError(describeError(err)));
  }, [repo, number, headSha]);

  useEffect(read, [read]);
  const generating = state?.status === "generating";
  useEffect(() => {
    if (!generating) {
      return;
    }
    const id = setInterval(read, POLL_MS);

    return () => clearInterval(id);
  }, [generating, read]);

  const write = (force: boolean) => {
    generatePullRequestGuide(repo, number, headSha, force)
      .then(setState)
      .catch((err: unknown) => setError(describeError(err)));
  };

  if (!state) {
    return error ? (
      <Banner tone="error">{error}</Banner>
    ) : (
      <div className="aw-center">
        <Spinner />
      </div>
    );
  }
  if (generating) {
    return (
      <div className="aw-center">
        <Spinner />
        <span className="aw-muted">Writing the guide</span>
      </div>
    );
  }
  const guide = state.guide;
  if (!guide) {
    return (
      <EmptyState
        icon={<Icons.BookIcon size={22} />}
        title={state.status === "failed" ? "Couldn't write a guide" : "No guide yet"}
        body={
          state.error ??
          "An agent reads the diff and writes an ordered tour of it, with what to look at closely."
        }
        action={
          hasControl ? (
            <Button size="sm" onClick={() => write(state.status === "failed")}>
              Write a guide
            </Button>
          ) : undefined
        }
      />
    );
  }
  const stops = [
    ...guide.stops.filter((s) => !s.mechanical),
    ...guide.stops.filter((s) => s.mechanical),
  ];

  return (
    <div className={styles.list}>
      {error && <Banner tone="error">{error}</Banner>}
      {state.stale && (
        <Banner
          tone="warning"
          trailing={
            hasControl ? (
              <Button variant="ghost" size="sm" onClick={() => write(true)}>
                Rewrite
              </Button>
            ) : undefined
          }
        >
          The pull request has moved on since this guide was written.
        </Banner>
      )}
      <Card>{renderPrMarkdown(guide.overview)}</Card>
      {posted && <Banner tone="success">Review posted.</Banner>}
      {stops.map((stop, i) => (
        <PrGuideStop
          key={stop.id}
          index={i + 1}
          stop={stop}
          files={files}
          target={{ repo, number, headSha }}
          drafts={drafts}
          composing={composing}
          onCompose={setComposing}
          onAdd={(at, body) => {
            setDrafts((d) => [
              ...d,
              { ...at, id: crypto.randomUUID(), end: at.start, body },
            ]);
            setComposing(null);
            setPosted(false);
          }}
          onRemove={(id) => setDrafts((d) => d.filter((x) => x.id !== id))}
          hasControl={hasControl}
          onError={setError}
        />
      ))}
      {hasControl && (
        <PullRequestReviewBar
          comments={drafts.length}
          files={new Set(drafts.map((d) => d.path)).size}
          onDiscard={() => setDrafts([])}
          onFinish={() => setFinishing(true)}
        />
      )}
      {finishing && (
        <PrReviewDialog
          repo={repo}
          number={number}
          drafts={drafts}
          onClose={() => setFinishing(false)}
          onPosted={() => {
            setFinishing(false);
            setDrafts([]);
            setPosted(true);
          }}
        />
      )}
    </div>
  );
}
