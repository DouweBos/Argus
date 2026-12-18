import { GaugeIcon, InfoIcon, PersonIcon } from "../../icons/Icons";
import { TranscriptDivider } from "../TranscriptDivider/TranscriptDivider";
import styles from "./NoteDivider.module.css";

export type NoteKind = "account" | "info" | "limit";

export interface NoteDividerProps {
  /** Picks the icon; an unknown kind falls back to `info`. */
  kind: NoteKind | string;
  /** "Continuing at 14:00". */
  label: string;
  className?: string;
  /** Opens where the note points ("Sent to @reviewer" opens that teammate); omit for a plain note. */
  onOpen?: () => void;
}

function NoteIcon({ kind }: { kind: string }) {
  switch (kind) {
    case "limit":
      return <GaugeIcon size={13} />;
    case "account":
      return <PersonIcon size={13} />;
    default:
      return <InfoIcon size={13} />;
  }
}

/** A muted note from the host or an embedder, drawn like a divider rather than as a reply. */
export function NoteDivider({
  kind,
  label,
  className,
  onOpen,
}: NoteDividerProps) {
  const divider = (
    <TranscriptDivider
      icon={<NoteIcon kind={kind} />}
      label={label}
      className={onOpen ? undefined : className}
    />
  );
  if (!onOpen) {
    return divider;
  }

  return (
    <button
      type="button"
      className={[styles.link, className].filter(Boolean).join(" ")}
      onClick={onOpen}
    >
      {divider}
    </button>
  );
}
