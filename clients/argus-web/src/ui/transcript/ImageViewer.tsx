import { useEffect, useState } from "react";
import {
  Dialog,
  DialogBody,
  FlatIconButton,
  Icons,
  InlineVideo,
} from "@argus/peacock";
import styles from "./ImageViewer.module.css";

export interface ViewerImage {
  src: string;
  alt: string;
}

/**
 * An image at full size, fitted to the window; a video plays. Given the other
 * images of its message, it pages across them with the arrows or arrow keys.
 */
export function ImageViewer({
  src,
  alt,
  video = false,
  images,
  index = 0,
  onClose,
}: {
  src?: string;
  alt?: string;
  video?: boolean;
  images?: readonly ViewerImage[];
  index?: number;
  onClose: () => void;
}) {
  const [at, setAt] = useState(index);
  const count = images?.length ?? 0;
  const shown = images?.[at] ?? { src: src ?? "", alt: alt ?? "" };
  useEffect(() => {
    if (count < 2) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setAt((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setAt((i) => Math.min(count - 1, i + 1));
      }
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  return (
    <Dialog
      title={count > 1 ? `${shown.alt} (${at + 1} of ${count})` : shown.alt}
      titleId="aw-image-viewer-title"
      size="full"
      onClose={onClose}
    >
      <DialogBody flush>
        {video ? (
          <InlineVideo autoPlay fit label={shown.alt} src={shown.src} />
        ) : count > 1 ? (
          <div className={styles.pager}>
            <FlatIconButton
              disabled={at === 0}
              icon={<Icons.ChevronLeftIcon size={14} />}
              label="Previous image"
              onClick={() => setAt(at - 1)}
            />
            <img className="aw-image-viewer" src={shown.src} alt={shown.alt} />
            <FlatIconButton
              disabled={at === count - 1}
              icon={<Icons.ChevronRightIcon size={14} />}
              label="Next image"
              onClick={() => setAt(at + 1)}
            />
          </div>
        ) : (
          <img className="aw-image-viewer" src={shown.src} alt={shown.alt} />
        )}
      </DialogBody>
    </Dialog>
  );
}
