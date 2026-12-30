import { useState, type MouseEvent } from "react";
import { Dialog } from "../Dialog/Dialog";
import { DialogBody } from "../Dialog/DialogBody";
import {
  ImagePlaceholder,
  type ImageLoadStatus,
} from "../ImagePlaceholder/ImagePlaceholder";
import styles from "./ToolResultImage.module.css";

export interface ToolResultImageProps {
  /** Absent while the image loads or after it failed. */
  src?: string;
  /** Default: `loaded` with a `src`, `loading` without. */
  status?: ImageLoadStatus;
  /** The image's own size, for the placeholder's frame. */
  width?: number;
  height?: number;
  /** Shown with the failed state. */
  onRetry?: () => void;
  /** The placeholder scrolled into view: time to fetch. */
  onVisible?: () => void;
  alt?: string;
  /** Fallback src if the primary fails to load (e.g. base64 behind a protocol). */
  fallbackSrc?: string;
  className?: string;
  /**
   * Override the built-in lightbox — desktop passes a handler that opens its
   * native image window. When omitted, clicking zooms via the Peacock Dialog.
   */
  onActivate?: (src: string) => void;
  onContextMenu?: (e: MouseEvent<HTMLImageElement>) => void;
}

/**
 * A tool-result image with click-to-zoom, or its placeholder while the
 * consumer fetches it (loading, or failed with Retry). The lightbox is the
 * Peacock Dialog unless `onActivate` overrides it.
 */
export function ToolResultImage({
  src,
  status = src ? "loaded" : "loading",
  width,
  height,
  onRetry,
  onVisible,
  alt = "tool result",
  fallbackSrc,
  className,
  onActivate,
  onContextMenu,
}: ToolResultImageProps) {
  const [zoomed, setZoomed] = useState(false);

  if (status !== "loaded" || !src) {
    return (
      <ImagePlaceholder
        className={`${styles.placeholder} ${className ?? ""}`}
        height={height}
        status={status === "failed" ? "failed" : "loading"}
        width={width}
        onRetry={onRetry}
        onVisible={onVisible}
      />
    );
  }

  const img = (
    <img
      alt={alt}
      className={`${styles.image} ${className ?? ""}`}
      onClick={() => (onActivate ? onActivate(src) : setZoomed(true))}
      onContextMenu={onContextMenu}
      onError={(e) => {
        const el = e.currentTarget;
        if (fallbackSrc && el.src !== fallbackSrc) {
          el.src = fallbackSrc;
        }
      }}
      src={src}
    />
  );

  return (
    <>
      {img}
      {zoomed && (
        <Dialog
          onClose={() => setZoomed(false)}
          size="full"
          title={alt}
          titleId="tool-result-image"
          className={styles.lightbox}
        >
          <DialogBody flush>
            <img alt={alt} className={styles.zoomImage} src={src} />
          </DialogBody>
        </Dialog>
      )}
    </>
  );
}
