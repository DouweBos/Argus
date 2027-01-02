import { type CSSProperties, useEffect, useRef } from "react";
import * as Icons from "../../icons/Icons";
import { Button } from "../Button/Button";
import { Spinner } from "../Spinner/Spinner";
import styles from "./ImagePlaceholder.module.css";

/** `unavailable`: the computer won't serve it, so there is nothing to retry. */
export type ImageLoadStatus = "failed" | "loaded" | "loading" | "unavailable";

/** Placeholder height when the image's size isn't known. */
export const IMAGE_PLACEHOLDER_HEIGHT = 80;

export interface ImagePlaceholderProps {
  status: "failed" | "loading" | "unavailable";
  /** The image's own size, so the frame matches it before the bytes arrive. */
  width?: number;
  height?: number;
  /** Tallest the frame may be; it keeps the aspect ratio. Default 320. */
  maxHeight?: number;
  /** A thumbnail: no text, the warning icon itself is the Retry button. */
  compact?: boolean;
  onRetry?: () => void;
  /** Fires each time the frame scrolls into view; at once without IntersectionObserver. */
  onVisible?: () => void;
  className?: string;
}

/**
 * Where a chat image will be: its frame at the image's size in the hover fill,
 * with a spinner while it loads, or a warning and Retry when it couldn't.
 */
export function ImagePlaceholder({
  status,
  width,
  height,
  maxHeight = 320,
  compact = false,
  onRetry,
  onVisible,
  className,
}: ImagePlaceholderProps) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useRef(onVisible);
  visible.current = onVisible;
  const watch = onVisible !== undefined;

  useEffect(() => {
    const el = ref.current;
    if (!el || !watch) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      visible.current?.();

      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          visible.current?.();
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(el);

    return () => observer.disconnect();
  }, [watch]);

  const sized: CSSProperties | undefined =
    !compact && width && height
      ? {
          aspectRatio: `${width} / ${height}`,
          width: `min(100%, ${width}px, ${Math.round((maxHeight * width) / height)}px)`,
        }
      : undefined;
  const classes = [
    styles.frame,
    compact && styles.compact,
    !compact && !sized && styles.unsized,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  if (status === "loading") {
    return (
      <div ref={ref} className={classes} style={sized}>
        <Spinner
          size={compact ? "xs" : "sm"}
          tone="muted"
          aria-label="Loading image"
        />
      </div>
    );
  }

  if (status === "unavailable") {
    return (
      <div ref={ref} className={`${classes} ${styles.failed}`} style={sized}>
        <span className={styles.message}>
          <Icons.WarningIcon size={14} className={styles.warning} />
          {compact ? null : "Image not available"}
        </span>
      </div>
    );
  }

  if (compact) {
    return (
      <div ref={ref} className={classes} style={sized}>
        <button
          aria-label="Couldn't load image. Retry"
          className={styles.compactRetry}
          title="Couldn't load image. Retry"
          type="button"
          onClick={onRetry}
        >
          <Icons.WarningIcon size={12} />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={`${classes} ${styles.failed}`}
      style={sized}
      role="alert"
    >
      <span className={styles.message}>
        <Icons.WarningIcon size={14} className={styles.warning} />
        Couldn&apos;t load image
      </span>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
