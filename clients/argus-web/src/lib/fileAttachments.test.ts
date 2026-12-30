import { describe, expect, it } from "vitest";
import {
  attachedFilesLine,
  attachmentKind,
  filesUploading,
  MAX_FILE_UPLOAD_BYTES,
  type PendingFile,
  splitAttachments,
  uploadRejection,
  withAttachedFiles,
} from "./fileAttachments";

const file = (name: string, path?: string): PendingFile => ({
  id: name,
  name,
  size: 10,
  path,
});

describe("composer file attachments", () => {
  it("turns any file into its kind of chip", () => {
    expect(attachmentKind({ name: "shot.png", type: "image/png" })).toBe("image");
    expect(attachmentKind({ name: "a.webp", type: "image/webp" })).toBe("image");
    expect(attachmentKind({ name: "clip.mp4", type: "video/mp4" })).toBe("video");
    expect(attachmentKind({ name: "clip.MOV", type: "" })).toBe("video");
    expect(attachmentKind({ name: "clip.m4v", type: "" })).toBe("video");
    expect(attachmentKind({ name: "report.pdf", type: "application/pdf" })).toBe(
      "file",
    );
    // The model can't take these as images, so they go as a path.
    expect(attachmentKind({ name: "logo.svg", type: "image/svg+xml" })).toBe("file");
    expect(attachmentKind({ name: "notes", type: "" })).toBe("file");
  });

  it("splits a mixed drop into images and files in one go", () => {
    const dropped = [
      { name: "a.png", type: "image/png" },
      { name: "spec.pdf", type: "application/pdf" },
      { name: "b.jpg", type: "image/jpeg" },
      { name: "clip.mov", type: "video/quicktime" },
    ];
    const { images, files } = splitAttachments(dropped);
    expect(images.map((f) => f.name)).toEqual(["a.png", "b.jpg"]);
    expect(files.map((f) => f.name)).toEqual(["spec.pdf", "clip.mov"]);
  });

  it("rejects a file over the upload cap, naming it", () => {
    expect(uploadRejection({ name: "ok.zip", size: MAX_FILE_UPLOAD_BYTES })).toBeNull();
    expect(
      uploadRejection({ name: "huge.mov", size: MAX_FILE_UPLOAD_BYTES + 1 }),
    ).toContain("huge.mov");
  });

  it("carries the attached files' paths on one line", () => {
    expect(attachedFilesLine([])).toBeNull();
    expect(attachedFilesLine([file("a.pdf")])).toBeNull();
    expect(attachedFilesLine([file("a.pdf", ".argus/attachments/1/a.pdf")])).toBe(
      "Attached file: @.argus/attachments/1/a.pdf",
    );
    expect(
      attachedFilesLine([
        file("a.pdf", ".argus/attachments/1/a.pdf"),
        file("my clip.mov", ".argus/attachments/2/my clip.mov"),
      ]),
    ).toBe(
      "Attached files: @.argus/attachments/1/a.pdf @.argus/attachments/2/my\\ clip.mov",
    );
  });

  it("puts the files' line after the typed text, a blank line between", () => {
    const files = [file("a.pdf", "x/a.pdf")];
    expect(withAttachedFiles("look", files)).toBe("look\n\nAttached file: @x/a.pdf");
    expect(withAttachedFiles("", files)).toBe("Attached file: @x/a.pdf");
    expect(withAttachedFiles("look", [])).toBe("look");
  });

  it("waits to send while a file uploads", () => {
    expect(filesUploading([])).toBe(false);
    expect(filesUploading([file("a", "a")])).toBe(false);
    expect(filesUploading([file("a", "a"), file("b")])).toBe(true);
  });
});
