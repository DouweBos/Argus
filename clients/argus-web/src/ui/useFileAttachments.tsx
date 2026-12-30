/**
 * The composer's non-image files: a chip each while it uploads to the
 * session's `.argus/attachments`, removed with an error naming it when it
 * can't. They stay out of the shared draft (spec/composites/shared-drafts.md).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banner, type FileAttachmentStripItem } from "@argus/peacock";
import { describeError } from "@argus/client-core";
import {
  attachmentKind,
  filesUploading,
  type PendingFile,
  revokePendingFile,
  uploadRejection,
  withAttachedFiles,
} from "../lib/fileAttachments";
import { request } from "../lib/request";
import { readVideoFrame } from "../lib/videoFrame";
import { currentTransport } from "../stores/connection";
import { ImageViewer } from "./transcript/ImageViewer";
import styles from "./ComposerNotes.module.css";

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

async function upload(sessionId: string, file: File): Promise<string> {
  const transport = currentTransport();
  if (!transport) {
    throw new Error("not connected");
  }
  const data = await readBase64(file);
  const saved = await request(
    transport,
    "sessions.upload_attachment",
    { session_id: sessionId, name: file.name, data },
    { timeoutMs: 120_000 },
  );

  return saved.relative_path;
}

export function useFileAttachments(sessionId: string | undefined) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<PendingFile | null>(null);
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => () => filesRef.current.forEach(revokePendingFile), []);

  const update = useCallback((id: string, patch: Partial<PendingFile>) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const drop = useCallback((id: string) => {
    setFiles((prev) => {
      const gone = prev.find((f) => f.id === id);
      if (gone) {
        revokePendingFile(gone);
      }

      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const add = useCallback(
    (picked: File[]) => {
      if (picked.length === 0) {
        return;
      }
      const problems: string[] = [];
      for (const file of picked) {
        const rejection = sessionId
          ? uploadRejection(file)
          : `Couldn't attach ${file.name}: this chat has no session to put it in`;
        if (rejection) {
          problems.push(rejection);
          continue;
        }
        const id = crypto.randomUUID();
        const video = attachmentKind(file) === "video";
        const objectUrl = video ? URL.createObjectURL(file) : undefined;
        setFiles((prev) => [
          ...prev,
          { id, name: file.name, size: file.size, video, objectUrl },
        ]);
        if (objectUrl) {
          void readVideoFrame(objectUrl).then((frame) => {
            if (!frame) {
              return;
            }
            if (!filesRef.current.some((f) => f.id === id)) {
              URL.revokeObjectURL(frame.posterUrl);

              return;
            }
            update(id, { posterUrl: frame.posterUrl, duration: frame.duration });
          });
        }
        upload(sessionId!, file).then(
          (path) => update(id, { path }),
          (e: unknown) => {
            drop(id);
            setError(`Couldn't attach ${file.name}: ${describeError(e)}`);
          },
        );
      }
      if (problems.length > 0) {
        setError(problems.join(". "));
      }
    },
    [sessionId, update, drop],
  );

  const remove = useCallback(
    (index: number) => {
      const file = filesRef.current[index];
      if (file) {
        drop(file.id);
      }
    },
    [drop],
  );

  /** After a send: the chips leave, their local copies freed. */
  const clear = useCallback(() => {
    filesRef.current.forEach(revokePendingFile);
    setFiles([]);
    setError(null);
  }, []);

  const strip = useMemo(
    () => ({
      files: files.map(
        (f): FileAttachmentStripItem => ({
          id: f.id,
          name: f.name,
          size: f.size,
          uploading: !f.path,
          video: f.video,
          posterUrl: f.posterUrl,
          duration: f.duration,
        }),
      ),
      onRemoveFile: remove,
      onOpenFile: (index: number) => setPlaying(files[index] ?? null),
    }),
    [files, remove],
  );

  const note = (
    <>
      {error && (
        <div className={styles.note}>
          <Banner tone="error" onDismiss={() => setError(null)}>
            {error}
          </Banner>
        </div>
      )}
      {playing?.objectUrl && (
        <ImageViewer
          alt={playing.name}
          src={playing.objectUrl}
          video
          onClose={() => setPlaying(null)}
        />
      )}
    </>
  );

  const withFiles = useCallback(
    (text: string) => withAttachedFiles(text, files),
    [files],
  );

  return {
    files,
    uploading: filesUploading(files),
    add,
    clear,
    /** The typed text with the files' `Attached files:` line. */
    withFiles,
    strip,
    /** The upload error and the video player, shown above the strip. */
    note,
  };
}
