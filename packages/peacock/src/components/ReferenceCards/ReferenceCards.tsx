import { Children, type ReactNode, useState } from "react";
import { Button } from "../Button/Button";
import { EntityKindIcon } from "../EntityPill/EntityPill";
import styles from "./ReferenceCards.module.css";

/** The kinds that get a card under a message; everything else stays a pill. */
export type ReferenceCardKind =
  | "agent"
  | "ciRun"
  | "issue"
  | "proposal"
  | "pullRequest"
  | "run"
  | "session";

/** Most cards drawn before the rest fold into "N more". */
export const REFERENCE_CARDS_SHOWN = 6;

export interface ReferenceCardsProps {
  /** One keyed card per reference, in the order the message links them. */
  children: ReactNode;
  className?: string;
  max?: number;
  /** `message` sits under a message bubble, in line with its text. */
  variant?: "message" | "plain";
}

/** The live cards under a message for what it links; past `max`, a "N more" that expands in place. */
export function ReferenceCards({
  children,
  className,
  max = REFERENCE_CARDS_SHOWN,
  variant = "plain",
}: ReferenceCardsProps) {
  const [expanded, setExpanded] = useState(false);
  const cards = Children.toArray(children);
  if (cards.length === 0) {
    return null;
  }
  const hidden = expanded ? 0 : Math.max(0, cards.length - max);
  const shown = hidden > 0 ? cards.slice(0, max) : cards;

  return (
    <div
      className={[
        styles.cards,
        variant === "message" ? styles.message : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {shown}
      {hidden > 0 && (
        <Button
          className={styles.more}
          size="sm"
          variant="ghost"
          onClick={() => setExpanded(true)}
        >
          {`${hidden} more`}
        </Button>
      )}
    </div>
  );
}

/** Holds a card's height while its data loads, so the transcript doesn't jump. */
export function ReferenceCardPlaceholder({
  kind,
}: {
  kind: ReferenceCardKind;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className={styles.placeholder}
      data-kind={kind}
    />
  );
}

/** What a link named that no longer resolves: muted, and not clickable. */
export function ReferenceGoneRow({
  kind,
  label,
}: {
  kind: ReferenceCardKind;
  /** The link's own text. */
  label: string;
}) {
  return (
    <div className={styles.gone}>
      <EntityKindIcon className={styles.goneIcon} kind={kind} size={12} />
      <span className={styles.goneLabel}>{label}</span>
      <span className={styles.goneNote}>No longer available</span>
    </div>
  );
}
