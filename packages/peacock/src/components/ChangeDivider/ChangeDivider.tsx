import { SwapIcon } from "../../icons/Icons";
import { TranscriptDivider } from "../TranscriptDivider/TranscriptDivider";

export interface ChangeDividerProps {
  /** "Switched to Codex · GPT-5.5". */
  label: string;
  className?: string;
}

/** Where the chat's runner, model or effort changed between turns. */
export function ChangeDivider({ label, className }: ChangeDividerProps) {
  return (
    <TranscriptDivider
      icon={<SwapIcon size={13} />}
      label={label}
      className={className}
    />
  );
}
