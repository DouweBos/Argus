// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatExportMimeType, downloadText } from "./download";

describe("downloadText", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clicks a download link for the file, then revokes its url", async () => {
    vi.useFakeTimers();
    const create = vi.fn<(blob: Blob) => string>(() => "blob:chat");
    const revoke = vi.fn<(url: string) => void>();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });

    downloadText("Fix login.md", "# Fix login", "text/markdown");

    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe("Fix login.md");
    expect(clicked[0]?.href).toBe("blob:chat");
    expect(document.querySelector("a")).toBeNull();
    const blob = create.mock.calls[0]?.[0];
    expect(blob?.type).toBe("text/markdown");
    expect(await blob?.text()).toBe("# Fix login");
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:chat");
  });

  it("types each format", () => {
    expect(chatExportMimeType("markdown")).toMatch(/^text\/markdown/);
    expect(chatExportMimeType("json")).toMatch(/^application\/json/);
  });
});
