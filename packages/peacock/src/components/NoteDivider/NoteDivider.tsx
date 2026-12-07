import { GaugeIcon, InfoIcon, PersonIcon } from "../../icons/Icons";
import { TranscriptDivider } from "../TranscriptDivider/TranscriptDivider";

export type NoteKind = "account" | "info" | "limit";

export interface NoteDividerProps {
  /** Picks the icon; an unknown kind falls back to `info`. */
  kind: NoteKind | string;
  /** "Continuing at 14:00". */
  label: string;
  className?: string;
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
export function NoteDivider({ kind, label, className }: NoteDividerProps) {
  return (
    <TranscriptDivider
      icon={<NoteIcon kind={kind} />}
      label={label}
      className={className}
    />
  );
}
