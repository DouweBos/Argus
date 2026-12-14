/**
 * Finish review: a verdict, an optional summary, and the drafted line comments,
 * posted to GitHub as one review.
 */

import { useState } from "react";
import {
  canPostReview,
  countOf,
  describeError,
  REVIEW_EVENTS,
  type ReviewDraft,
  type ReviewEvent,
  reviewCommentWire,
} from "@argus/client-core";
import {
  Banner,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  SegmentedControl,
  TextArea,
} from "@argus/peacock";
import { postPullRequestReview } from "../../../stores/pullRequestDetail";
import styles from "./PullRequestDetail.module.css";

export function PrReviewDialog({
  repo,
  number,
  drafts,
  onPosted,
  onClose,
}: {
  repo: string;
  number: number;
  drafts: ReviewDraft[];
  onPosted: () => void;
  onClose: () => void;
}) {
  const [event, setEvent] = useState<ReviewEvent>("COMMENT");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = () => {
    setPosting(true);
    setError(null);
    postPullRequestReview(
      repo,
      number,
      event,
      body.trim(),
      drafts.map(reviewCommentWire),
    )
      .then(onPosted)
      .catch((err: unknown) => setError(describeError(err)))
      .finally(() => setPosting(false));
  };

  return (
    <Dialog
      title="Finish review"
      titleId="aw-pr-finish-review"
      size="medium"
      onClose={onClose}
    >
      <DialogBody>
        <div className={styles.reviewForm}>
          {error && <Banner tone="error">{error}</Banner>}
          <SegmentedControl
            aria-label="Verdict"
            size="md"
            value={event}
            options={REVIEW_EVENTS}
            onChange={setEvent}
          />
          <TextArea
            rows={5}
            value={body}
            placeholder="Leave a summary (optional)"
            onChange={(e) => setBody(e.target.value)}
          />
          <span className="aw-muted">
            {drafts.length === 0
              ? "No line comments"
              : `${countOf(drafts.length, "line comment")} go with it`}
          </span>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={posting || !canPostReview(event, drafts.length, body)}
          onClick={post}
        >
          {posting ? "Posting" : "Post review"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
