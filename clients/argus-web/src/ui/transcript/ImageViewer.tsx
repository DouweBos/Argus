import { Dialog, DialogBody } from "@argus/peacock";

/** An attached image at full size, fitted to the window. */
export function ImageViewer({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  return (
    <Dialog title={alt} titleId="aw-image-viewer-title" size="full" onClose={onClose}>
      <DialogBody flush>
        <img className="aw-image-viewer" src={src} alt={alt} />
      </DialogBody>
    </Dialog>
  );
}
