/**
 * One stop of the review guide: its summary and flags, its hunks with their
 * line comments, and questions about it answered by a read-only agent.
 */

import type { RemoteReviewGuideStop } from "@argus/remote-protocol";
import { useState } from "react";
import {
  describeError,
  draftAnchor,
  type ReviewDraft,
  stopFiles,
  guideFilePath,
} from "@argus/client-core";
import {
  type DiffFile,
  DiffLineComment,
  DiffLineCommentForm,
  FileDiffCard,
  ReviewGuideStopCard,
} from "@argus/peacock";
import { askAboutGuideStop } from "../../../stores/pullRequestDetail";
import { renderPrMarkdown } from "./prParts";

export type DraftAt = Pick<ReviewDraft, "path" | "side" | "start">;

export interface GuideTarget {
  repo: string;
  number: number;
  headSha: string | null;
}

function sameLine(a: DraftAt, b: DraftAt): boolean {
  return a.path === b.path && a.side === b.side && a.start === b.start;
}

export function PrGuideStop({
  index,
  stop,
  files,
  target,
  drafts,
  composing,
  onCompose,
  onAdd,
  onRemove,
  hasControl,
  onError,
}: {
  index: number;
  stop: RemoteReviewGuideStop;
  /** The guide's whole patch, parsed. */
  files: DiffFile[];
  target: GuideTarget;
  drafts: ReviewDraft[];
  composing: DraftAt | null;
  onCompose: (at: DraftAt | null) => void;
  onAdd: (at: DraftAt, body: string) => void;
  onRemove: (id: string) => void;
  hasControl: boolean;
  onError: (message: string) => void;
}) {
  const [answers, setAnswers] = useState<
    { question: string; answer: string }[]
  >([]);
  const [asking, setAsking] = useState(false);

  const ask = (question: string) => {
    setAsking(true);
    askAboutGuideStop(
      target.repo,
      target.number,
      target.headSha,
      stop.id,
      question,
    )
      .then((answer) => setAnswers((a) => [...a, { question, answer }]))
      .catch((err: unknown) => onError(describeError(err)))
      .finally(() => setAsking(false));
  };

  const cards = stopFiles(files, stop).map((file) => {
    const path = guideFilePath(file);

    return (
      <FileDiffCard
        key={path}
        file={file}
        onLineClick={
          hasControl
            ? (line) => {
                const anchor = draftAnchor(line);
                if (anchor) {
                  onCompose({ path, side: anchor.side, start: anchor.line });
                }
              }
            : undefined
        }
        renderAfterLine={(line) => {
          const anchor = draftAnchor(line);
          if (!anchor) {
            return null;
          }
          const at = { path, side: anchor.side, start: anchor.line };
          const here = drafts.filter((d) => sameLine(d, at));
          const open = composing !== null && sameLine(composing, at);
          if (here.length === 0 && !open) {
            return null;
          }

          return (
            <>
              {here.map((d) => (
                <DiffLineComment key={d.id} onRemove={() => onRemove(d.id)}>
                  {renderPrMarkdown(d.body)}
                </DiffLineComment>
              ))}
              {open && (
                <DiffLineCommentForm
                  label={`Line ${anchor.line}`}
                  onSubmit={(body) => onAdd(at, body)}
                  onCancel={() => onCompose(null)}
                />
              )}
            </>
          );
        }}
      />
    );
  });

  return (
    <ReviewGuideStopCard
      index={index}
      title={stop.title}
      mechanical={stop.mechanical}
      summary={renderPrMarkdown(stop.summary)}
      flags={stop.look_closely.map((f) => ({
        location: f.path
          ? `${f.path}${f.line != null ? `:${f.line}` : ""}`
          : null,
        note: f.note,
      }))}
      files={cards.length > 0 ? cards : undefined}
      answers={answers.map((a) => ({
        question: a.question,
        answer: renderPrMarkdown(a.answer),
      }))}
      onAsk={hasControl ? ask : undefined}
      asking={asking}
    />
  );
}
