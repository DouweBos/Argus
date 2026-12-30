import { Dialog, DialogBody, InlineVideo } from "@argus/peacock";

/** An attached image at full size, fitted to the window; a video plays. */
export function ImageViewer({
  src,
  alt,
  video = false,
  onClose,
}: {
  src: string;
  alt: string;
  video?: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog title={alt} titleId="aw-image-viewer-title" size="full" onClose={onClose}>
      <DialogBody flush>
        {video ? (
          <InlineVideo autoPlay fit label={alt} src={src} />
        ) : (
          <img className="aw-image-viewer" src={src} alt={alt} />
        )}
      </DialogBody>
    </Dialog>
  );
}
