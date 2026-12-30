import { useState } from "react";
import { CloseIcon } from "../../icons/Icons";
import {
  ContextMenu,
  type ContextMenuItem,
  type ContextMenuPosition,
} from "../ContextMenu/ContextMenu";
import {
  FileAttachmentChip,
  VideoAttachmentThumb,
} from "../FileAttachmentChip/FileAttachmentChip";
import styles from "./ImageAttachmentStrip.module.css";

export interface ImageAttachmentStripItem {
  name: string;
  previewUrl: string;
  /** Numbered marks drawn on the image, shown as a count on the thumbnail. */
  markCount?: number;
}

/** A non-image file in the strip; a video is one too. */
export interface FileAttachmentStripItem {
  /** Stable key; defaults to the name and position. */
  id?: string;
  name: string;
  /** Bytes. */
  size: number;
  uploading?: boolean;
  /** A video file: its first frame when `posterUrl` is set, else a file chip with the video icon. */
  video?: boolean;
  posterUrl?: string;
  /** A video's length, in seconds. */
  duration?: number;
}

export interface ImageAttachmentStripProps {
  items: ImageAttachmentStripItem[];
  onRemove: (index: number) => void;
  /** Shown after the images, in this order. */
  files?: FileAttachmentStripItem[];
  onRemoveFile?: (index: number) => void;
  /** A video thumbnail was clicked; file chips aren't clickable. */
  onOpenFile?: (index: number) => void;
  onPreview?: (index: number) => void;
  /** The thumbnail's tooltip and what clicking it does, e.g. "Edit Image"; defaults to the file name. */
  previewLabel?: string;
  /** A thumbnail's right-click menu. */
  menuItems?: (index: number) => ContextMenuItem[];
  /** When true, the strip scrolls horizontally instead of wrapping. */
  scroll?: boolean;
  className?: string;
}

export function ImageAttachmentStrip({
  items,
  onRemove,
  onPreview,
  previewLabel,
  menuItems,
  scroll,
  className,
  files = [],
  onRemoveFile,
  onOpenFile,
}: ImageAttachmentStripProps) {
  const [menu, setMenu] = useState<{
    index: number;
    at: ContextMenuPosition;
  } | null>(null);
  if (items.length === 0 && files.length === 0) {
    return null;
  }

  const classes = [
    styles.strip,
    scroll ? styles.stripScroll : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      {items.map((item, i) => (
        <div key={item.name + i} className={styles.thumb}>
          <button
            aria-label={
              previewLabel ? `${previewLabel}: ${item.name}` : item.name
            }
            className={[
              styles.previewBtn,
              previewLabel ? styles.previewEdit : "",
            ]
              .filter(Boolean)
              .join(" ")}
            title={previewLabel ?? item.name}
            type="button"
            onClick={() => onPreview?.(i)}
            onContextMenu={
              menuItems
                ? (e) => {
                    e.preventDefault();
                    setMenu({ index: i, at: { x: e.clientX, y: e.clientY } });
                  }
                : undefined
            }
          >
            <img alt={item.name} className={styles.img} src={item.previewUrl} />
          </button>
          {item.markCount ? (
            <span
              aria-label={`${item.markCount} marks`}
              className={styles.markCount}
            >
              {item.markCount}
            </span>
          ) : null}
          <button
            aria-label={`Remove ${item.name}`}
            className={styles.remove}
            title="Remove"
            type="button"
            onClick={() => onRemove(i)}
          >
            <CloseIcon size={8} />
          </button>
        </div>
      ))}
      {files.map((file, i) => {
        const key = file.id ?? `${file.name}-${i}`;
        const remove = () => onRemoveFile?.(i);

        return file.video && file.posterUrl ? (
          <VideoAttachmentThumb
            key={key}
            duration={file.duration}
            name={file.name}
            posterUrl={file.posterUrl}
            onOpen={() => onOpenFile?.(i)}
            onRemove={remove}
          />
        ) : (
          <FileAttachmentChip
            key={key}
            name={file.name}
            size={file.size}
            uploading={file.uploading}
            video={file.video}
            onRemove={remove}
          />
        );
      })}
      {menu && menuItems && (
        <ContextMenu
          items={menuItems(menu.index)}
          position={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
