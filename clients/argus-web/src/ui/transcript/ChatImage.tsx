/**
 * A chat image fetched on demand: its placeholder at the image's size until it
 * scrolls into view and loads, then the image (spec: transcript-image).
 */

import type { ChatImageRef, ChatImageScope } from "@argus/client-core";
import { ToolResultImage } from "@argus/peacock";
import { useChatImage } from "../../stores/chatImages";

export function ChatImage({
  scope,
  imageRef,
  alt,
  className,
}: {
  scope: ChatImageScope;
  imageRef: ChatImageRef;
  alt?: string;
  className?: string;
}) {
  const { state, load, retry } = useChatImage(scope, imageRef);

  return (
    <ToolResultImage
      alt={alt}
      className={className}
      height={imageRef.height}
      src={state?.status === "loaded" ? state.url : undefined}
      status={state?.status ?? "loading"}
      width={imageRef.width}
      onRetry={retry}
      onVisible={load}
    />
  );
}
