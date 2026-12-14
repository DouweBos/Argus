import { useState } from "react";
import { CloseIcon } from "../../icons/Icons";
import {
  ContextMenu,
  type ContextMenuItem,
  type ContextMenuPosition,
} from "../ContextMenu/ContextMenu";
import styles from "./ImageAttachmentStrip.module.css";

export interface ImageAttachmentStripItem {
  name: string;
  previewUrl: string;
  /** Numbered marks drawn on the image, shown as a count on the thumbnail. */
  markCount?: number;
}

export interface ImageAttachmentStripProps {
  items: ImageAttachmentStripItem[];
  onRemove: (index: number) => void;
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
}: ImageAttachmentStripProps) {
  const [menu, setMenu] = useState<{
    index: number;
    at: ContextMenuPosition;
  } | null>(null);
  if (items.length === 0) {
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
