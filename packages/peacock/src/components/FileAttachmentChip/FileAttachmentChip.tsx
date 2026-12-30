import { CloseIcon, FileIcon, PlayIcon, VideoIcon } from "../../icons/Icons";
import {
  fileExtensionLabel,
  formatDuration,
  formatFileSize,
  middleTruncate,
} from "../../lib/attachmentFormat";
import { FileTypeBadge } from "../FileTypeBadge/FileTypeBadge";
import { Spinner } from "../Spinner/Spinner";
import styles from "./FileAttachmentChip.module.css";

export interface FileAttachmentChipProps {
  name: string;
  /** Bytes, shown once the file is up. */
  size: number;
  /** Still reaching the session's machine: "Uploading" with a spinner instead of the size. */
  uploading?: boolean;
  /** A video whose first frame couldn't be read: the video icon instead of the type badge. */
  video?: boolean;
  onRemove: () => void;
  className?: string;
}

/** A non-image file waiting to go out with the next message. Clicking it does nothing. */
export function FileAttachmentChip({
  name,
  size,
  uploading,
  video,
  onRemove,
  className,
}: FileAttachmentChipProps) {
  return (
    <div
      aria-label={uploading ? `${name}, uploading` : `Attached file ${name}`}
      className={[styles.chip, className ?? ""].filter(Boolean).join(" ")}
      role="group"
      title={name}
    >
      <span className={styles.icon}>
        <ChipIcon name={name} video={video} />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>{middleTruncate(name)}</span>
        <span className={styles.meta}>
          {uploading ? (
            <>
              <Spinner aria-label="Uploading" size="xs" tone="muted" />
              Uploading
            </>
          ) : (
            formatFileSize(size)
          )}
        </span>
      </span>
      <RemoveBadge name={name} onRemove={onRemove} />
    </div>
  );
}

export interface VideoAttachmentThumbProps {
  name: string;
  /** The video's first frame, square-cropped. */
  posterUrl: string;
  /** Seconds; no badge text while unknown. */
  duration?: number;
  /** Opens the video, playing. */
  onOpen?: () => void;
  onRemove: () => void;
  className?: string;
}

/** A video waiting to go out: its first frame with a play badge and its length. */
export function VideoAttachmentThumb({
  name,
  posterUrl,
  duration,
  onOpen,
  onRemove,
  className,
}: VideoAttachmentThumbProps) {
  return (
    <div className={[styles.thumb, className ?? ""].filter(Boolean).join(" ")}>
      <button
        aria-label={`Play ${name}`}
        className={styles.open}
        title={name}
        type="button"
        onClick={onOpen}
      >
        <img alt="" className={styles.poster} src={posterUrl} />
        <span className={styles.play}>
          <PlayIcon size={9} />
        </span>
        {duration !== undefined && (
          <span className={styles.duration}>{formatDuration(duration)}</span>
        )}
      </button>
      <RemoveBadge name={name} onRemove={onRemove} />
    </div>
  );
}

function ChipIcon({ name, video }: { name: string; video?: boolean }) {
  if (video) {
    return <VideoIcon size={18} />;
  }
  const ext = fileExtensionLabel(name);

  return ext ? (
    <FileTypeBadge color="var(--text-secondary)" label={ext} size={26} />
  ) : (
    <FileIcon size={18} />
  );
}

function RemoveBadge({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) {
  return (
    <button
      aria-label={`Remove ${name}`}
      className={styles.remove}
      title="Remove"
      type="button"
      onClick={onRemove}
    >
      <CloseIcon size={8} />
    </button>
  );
}
