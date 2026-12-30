/**
 * Non-image files in the composer (spec/components/composer-attachments.md):
 * which chip a file becomes, the upload's size cap, and the line a send
 * carries so the agent opens them. Mirrors the native `PendingFile`.
 */

import { ACCEPTED_IMAGE_TYPES } from "./images";

export type AttachmentKind = "file" | "image" | "video";

/** A file waiting to go out with the next message; a video is one too. */
export interface PendingFile {
  id: string;
  name: string;
  size: number;
  /** From the worktree root, where the agent reads it; unset while it uploads. */
  path?: string;
  video?: boolean;
  /** A video's first frame, square-cropped; unset when it couldn't be read. */
  posterUrl?: string;
  /** A video's length, in seconds. */
  duration?: number;
  /** The local file, to play a video from. */
  objectUrl?: string;
}

/** What one gateway frame carries: `sessions.upload_attachment`'s cap. */
export const MAX_FILE_UPLOAD_BYTES = 8 * 1024 * 1024;

const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "m4v"]);
const IMAGE_TYPES = new Set(ACCEPTED_IMAGE_TYPES.split(","));

function extension(name: string): string {
  const dot = name.lastIndexOf(".");

  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** An image the model takes, a video, or any other file (an SVG or HEIC included: it goes as a path). */
export function attachmentKind(file: { name: string; type: string }): AttachmentKind {
  if (IMAGE_TYPES.has(file.type)) {
    return "image";
  }
  if (file.type.startsWith("video/") || VIDEO_EXTENSIONS.has(extension(file.name))) {
    return "video";
  }

  return "file";
}

/** A drop, paste or pick split by chip kind, so each lands in one go. */
export function splitAttachments<F extends { name: string; type: string }>(
  files: F[],
): { images: F[]; files: F[] } {
  const images: F[] = [];
  const others: F[] = [];
  for (const file of files) {
    (attachmentKind(file) === "image" ? images : others).push(file);
  }

  return { images, files: others };
}

/** Why a file can't go, named so the user knows which one; null when it can. */
export function uploadRejection(file: { name: string; size: number }): string | null {
  return file.size > MAX_FILE_UPLOAD_BYTES
    ? `${file.name} is too large to attach (over 8 MB)`
    : null;
}

/** `Attached files: @a @b\ c`, or null with nothing uploaded. */
export function attachedFilesLine(files: PendingFile[]): string | null {
  const paths = files.flatMap((f) => (f.path ? [f.path] : []));
  if (paths.length === 0) {
    return null;
  }
  const list = paths.map((p) => `@${p.replaceAll(" ", "\\ ")}`).join(" ");

  return `Attached ${paths.length === 1 ? "file" : "files"}: ${list}`;
}

/** The typed text with the files' line after a blank line, or the line alone. */
export function withAttachedFiles(text: string, files: PendingFile[]): string {
  const line = attachedFilesLine(files);
  if (!line) {
    return text;
  }

  return text ? `${text}\n\n${line}` : line;
}

/** Whether Send has to wait: a file still on its way to the session's machine. */
export function filesUploading(files: PendingFile[]): boolean {
  return files.some((f) => !f.path);
}

export function revokePendingFile(file: PendingFile): void {
  if (file.posterUrl) {
    URL.revokeObjectURL(file.posterUrl);
  }
  if (file.objectUrl) {
    URL.revokeObjectURL(file.objectUrl);
  }
}

/** The files a clipboard carries, any type. */
export function clipboardFiles(data: DataTransfer | null): File[] {
  const out: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind === "file") {
      const file = item.getAsFile();
      if (file) {
        out.push(file);
      }
    }
  }

  return out;
}
