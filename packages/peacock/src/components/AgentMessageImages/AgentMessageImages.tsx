import type { ImageLoadStatus } from "../ImagePlaceholder/ImagePlaceholder";
import { ToolResultImage } from "../ToolResultImage/ToolResultImage";
import styles from "./AgentMessageImages.module.css";

export interface AgentMessageImage {
  /** The image's accessibility label, from the markdown's alt text. */
  alt: string;
  src?: string;
  status: ImageLoadStatus;
  onRetry?: () => void;
  onVisible?: () => void;
  /** Opens the image viewer at this image. */
  onActivate?: () => void;
}

/**
 * The images of a line an agent wrote as nothing but `![alt](path)`, drawn in
 * its place in a row that wraps at the message's width (spec: transcript-image).
 */
export function AgentMessageImages({
  images,
}: {
  images: readonly AgentMessageImage[];
}) {
  return (
    <div className={styles.row}>
      {images.map((image, i) => (
        <ToolResultImage
          key={`${i}:${image.alt}`}
          alt={image.alt || "Image"}
          src={image.src}
          status={image.status}
          onActivate={image.onActivate ? () => image.onActivate?.() : undefined}
          onRetry={image.onRetry}
          onVisible={image.onVisible}
        />
      ))}
    </div>
  );
}
