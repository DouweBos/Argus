import { type ImageMark, MARK_KIND_LABEL } from "@argus/client-core";
import { FlatIconButton, Icons, ImageMarkBadge, TextArea } from "@argus/peacock";
import { useEffect, useRef } from "react";
import styles from "./ImageEditorDialog.module.css";

/** A numbered row per pin, box and arrow with its note; redactions and strokes aren't listed. */
export function MarkList({
  marks,
  focused,
  onFocus,
  onNote,
  onRemove,
}: {
  marks: ImageMark[];
  focused: string | null;
  onFocus: (id: string | null) => void;
  onNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className={styles.markList}>
      {marks.length === 0 && (
        <p className={styles.emptyHint}>
          Pins, boxes and arrows are numbered, and their notes go out with the image.
        </p>
      )}
      {marks.map((m, i) => (
        <MarkRow
          key={m.id}
          focused={focused === m.id}
          mark={m}
          number={i + 1}
          onBlur={() => onFocus(null)}
          onFocus={() => onFocus(m.id)}
          onNote={(note) => onNote(m.id, note)}
          onRemove={() => onRemove(m.id)}
        />
      ))}
    </div>
  );
}

function MarkRow({
  mark,
  number,
  focused,
  onFocus,
  onBlur,
  onNote,
  onRemove,
}: {
  mark: ImageMark;
  number: number;
  focused: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onNote: (note: string) => void;
  onRemove: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focused && document.activeElement !== field.current) {
      field.current?.focus();
    }
  }, [focused]);

  return (
    <div className={[styles.markRow, focused ? styles.markRowFocused : ""].filter(Boolean).join(" ")}>
      <ImageMarkBadge number={number} />
      <div className={styles.markBody}>
        <span className={styles.markKind}>{MARK_KIND_LABEL[mark.kind]}</span>
        <TextArea
          ref={field}
          aria-label={`Note for mark ${number}`}
          className={styles.note}
          placeholder="Add a note"
          rows={1}
          value={mark.note}
          onBlur={onBlur}
          onChange={(e) => onNote(e.target.value)}
          onFocus={onFocus}
        />
      </div>
      <FlatIconButton
        icon={<Icons.TrashIcon size={12} />}
        label={`Remove mark ${number}`}
        size="sm"
        title={`Remove mark ${number}`}
        onClick={onRemove}
      />
    </div>
  );
}
