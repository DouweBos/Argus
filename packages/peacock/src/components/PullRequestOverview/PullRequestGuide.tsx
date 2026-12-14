/**
 * A pull request's review guide: one card per stop (what changed, what to look
 * at closely, its hunks, questions about it), and the bar that finishes the
 * drafted line comments as one review.
 */

import { type ReactNode, useState } from "react";
import { EyeIcon, SendIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { Chip } from "../Chip/Chip";
import { Input } from "../Input/Input";
import styles from "./PullRequestGuide.module.css";

export interface GuideFlagView {
  /** `src/app.ts:42`; null when it names no line. */
  location: string | null;
  note: string;
}

export interface GuideAnswerView {
  question: string;
  answer: ReactNode;
}

export interface ReviewGuideStopCardProps {
  index: number;
  title: string;
  /** Renames, formatting, generated files: skimmed. */
  mechanical?: boolean;
  summary: ReactNode;
  flags?: GuideFlagView[];
  /** The stop's hunks, commentable. */
  files?: ReactNode;
  answers?: GuideAnswerView[];
  /** Absent without control: no questions. */
  onAsk?: (question: string) => void;
  asking?: boolean;
}

export function ReviewGuideStopCard({
  index,
  title,
  mechanical = false,
  summary,
  flags = [],
  files,
  answers = [],
  onAsk,
  asking = false,
}: ReviewGuideStopCardProps) {
  const [question, setQuestion] = useState("");
  const ask = () => {
    const q = question.trim();
    if (q && onAsk) {
      onAsk(q);
      setQuestion("");
    }
  };

  return (
    <article className={styles.stop}>
      <header className={styles.head}>
        <span className={styles.index}>{index}</span>
        <strong className={styles.title}>{title}</strong>
        {mechanical && <Chip muted>Skim</Chip>}
      </header>
      <div className={styles.summary}>{summary}</div>
      {flags.length > 0 && (
        <ul className={styles.flags} aria-label="Look closely">
          {flags.map((flag, i) => (
            <li key={i}>
              <EyeIcon size={12} />
              <span>
                {flag.location && <code>{flag.location}</code>} {flag.note}
              </span>
            </li>
          ))}
        </ul>
      )}
      {files && <div className={styles.files}>{files}</div>}
      {answers.map((a, i) => (
        <div key={i} className={styles.answer}>
          <span className={styles.question}>{a.question}</span>
          <div>{a.answer}</div>
        </div>
      ))}
      {onAsk && (
        <div className={styles.ask}>
          <Input
            value={question}
            disabled={asking}
            placeholder={asking ? "Answering" : "Ask about this stop"}
            aria-label="Ask about this stop"
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                ask();
              }
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={asking || !question.trim()}
            onClick={ask}
          >
            Ask
          </Button>
        </div>
      )}
    </article>
  );
}

/** The drafts under the guide: how many, Discard, and Finish review. */
export function PullRequestReviewBar({
  comments,
  files,
  onDiscard,
  onFinish,
}: {
  comments: number;
  files: number;
  onDiscard?: () => void;
  onFinish: () => void;
}) {
  return (
    <div className={styles.bar}>
      <div className={styles.barText}>
        <strong>
          {comments === 0
            ? "No comments yet"
            : `${comments} comment${comments === 1 ? "" : "s"}`}
        </strong>
        <span>
          {comments === 0
            ? "Click a line number to comment"
            : `on ${files} file${files === 1 ? "" : "s"}`}
        </span>
      </div>
      {comments > 0 && onDiscard && (
        <Button variant="ghost" size="sm" onClick={onDiscard}>
          Discard
        </Button>
      )}
      <Button size="sm" leading={<SendIcon size={12} />} onClick={onFinish}>
        Finish review
      </Button>
    </div>
  );
}
