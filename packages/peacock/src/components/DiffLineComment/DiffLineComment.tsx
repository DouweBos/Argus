/**
 * A line comment inside a diff: a draft waiting to be posted with a review,
 * or the form that writes one.
 */

import { type ReactNode, useState } from "react";
import { Button } from "../Button/Button";
import { TextArea } from "../Input/Input";
import styles from "./DiffLineComment.module.css";

/** A draft under its line: the text, and Remove. */
export function DiffLineComment({
  children,
  onRemove,
}: {
  children: ReactNode;
  onRemove?: () => void;
}) {
  return (
    <div className={styles.wrap}>
      <div className={styles.draft}>
        <div className={styles.body}>{children}</div>
        {onRemove && (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

/** Writes a draft; ⌘↩ adds it. */
export function DiffLineCommentForm({
  label,
  onSubmit,
  onCancel,
}: {
  /** "Line 42", "Lines 40–42". */
  label: string;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}) {
  const [body, setBody] = useState("");
  const empty = !body.trim();

  return (
    <div className={styles.wrap}>
      <div className={styles.form}>
        <span className={styles.label}>{label}</span>
        <TextArea
          autoFocus
          rows={3}
          value={body}
          placeholder="Leave a comment on this line"
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !empty) {
              e.preventDefault();
              onSubmit(body.trim());
            }
            if (e.key === "Escape") {
              onCancel();
            }
          }}
        />
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={empty}
            onClick={() => onSubmit(body.trim())}
          >
            Add comment
          </Button>
        </div>
      </div>
    </div>
  );
}
