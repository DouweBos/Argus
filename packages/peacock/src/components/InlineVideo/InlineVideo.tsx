import { Spinner } from "../Spinner/Spinner";
import styles from "./InlineVideo.module.css";

export interface InlineVideoProps {
  /** Shown while loading, on failure, and as the player's accessible name. */
  label: string;
  /** Null while the file is still being fetched. */
  src: string | null;
  error?: string | null;
  /** Starts playing as soon as it can, e.g. opened from an attachment. */
  autoPlay?: boolean;
  /** Fills a viewer: centred, fitted to the window's height, no margin. */
  fit?: boolean;
}

/** A video in the flow of text: a player once it's ready, its name while it loads. */
export function InlineVideo({
  autoPlay,
  error,
  fit,
  label,
  src,
}: InlineVideoProps) {
  if (error) {
    return (
      <span className={styles.placeholder}>
        {label} — {error}
      </span>
    );
  }
  if (!src) {
    return (
      <span className={styles.placeholder}>
        <Spinner size="xs" tone="muted" />
        {label}
      </span>
    );
  }

  return (
    <video
      aria-label={label}
      autoPlay={autoPlay}
      className={fit ? `${styles.video} ${styles.fit}` : styles.video}
      controls
      preload="metadata"
      src={src}
    >
      {/* Ticket videos are screen recordings with no captions to offer. */}
      <track kind="captions" />
    </video>
  );
}
