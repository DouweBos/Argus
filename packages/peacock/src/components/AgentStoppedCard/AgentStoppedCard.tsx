import { WarningIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { CalloutCard } from "../CalloutCard/CalloutCard";
import { Spinner } from "../Spinner/Spinner";
import styles from "./AgentStoppedCard.module.css";

export interface AgentStoppedCardProps {
  title: string;
  detail?: string | null;
  /** `warning` for a stop the user can fix (disk, limit, sign-in), `error` otherwise. */
  tone?: "error" | "warning";
  /** Renders a Resume button; omit for clients that can't control the agent. */
  onResume?: () => void;
  /** Renders Start New Agent instead, for an agent that can't be resumed. */
  onStartNew?: () => void;
  /** The action is in flight. */
  busy?: boolean;
  /** Why the last resume or start failed. */
  error?: string | null;
  className?: string;
}

/** Above a stopped agent's composer: why it stopped and how to get it going again. */
export function AgentStoppedCard({
  title,
  detail,
  tone = "error",
  onResume,
  onStartNew,
  busy = false,
  error,
  className,
}: AgentStoppedCardProps) {
  const onAction = onResume ?? onStartNew;
  const [idle, working] = onResume
    ? ["Resume", "Resuming"]
    : ["Start New Agent", "Starting"];
  const label = busy ? working : idle;

  return (
    <CalloutCard
      actions={
        onAction && (
          <Button
            disabled={busy}
            leading={
              busy ? (
                <Spinner aria-label={label} size="xs" tone="neutral" />
              ) : undefined
            }
            size="sm"
            variant="primary"
            onClick={onAction}
          >
            {label}
          </Button>
        )
      }
      className={className}
      leading={
        <WarningIcon
          className={tone === "warning" ? styles.warning : styles.error}
          size={14}
        />
      }
      meta={
        (detail || error) && (
          <>
            {detail}
            {error && (
              <span className={styles.failure} role="alert">
                {error}
              </span>
            )}
          </>
        )
      }
      role="status"
      title={title}
      tone={tone}
    />
  );
}
