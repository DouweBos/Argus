/** A video's first frame and length, read in the browser for its composer chip. */

export interface VideoFrame {
  /** The first frame, square-cropped, as an object URL. */
  posterUrl: string;
  /** Seconds; unset when the browser couldn't tell. */
  duration?: number;
}

const SIDE = 192;
const TIMEOUT_MS = 8000;

/** Null when the browser can't decode it: the chip falls back to a file with the video icon. */
export function readVideoFrame(src: string): Promise<VideoFrame | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let done = false;
    const finish = (frame: VideoFrame | null) => {
      if (done) {
        return;
      }
      done = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(frame);
    };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS);

    video.muted = true;
    video.preload = "auto";
    video.playsInline = true;
    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      // A hair in: some encoders leave frame zero black.
      video.currentTime = Math.min(0.1, (video.duration || 0) / 2);
    };
    video.onseeked = () => {
      const w = video.videoWidth;
      const h = video.videoHeight;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx || w === 0 || h === 0) {
        finish(null);

        return;
      }
      const side = Math.min(w, h);
      canvas.width = SIDE;
      canvas.height = SIDE;
      ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIDE, SIDE);
      const duration = Number.isFinite(video.duration) ? video.duration : undefined;
      canvas.toBlob(
        (blob) =>
          finish(blob ? { posterUrl: URL.createObjectURL(blob), duration } : null),
        "image/jpeg",
        0.85,
      );
    };
    video.src = src;
  });
}
