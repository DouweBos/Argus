import { describe, expect, it } from "vitest";
import {
  fileExtensionLabel,
  formatDuration,
  formatFileSize,
  middleTruncate,
} from "./attachmentFormat";

describe("attachment chip wording", () => {
  it("formats a file size in decimal units", () => {
    expect(formatFileSize(0)).toBe("0 bytes");
    expect(formatFileSize(1)).toBe("1 byte");
    expect(formatFileSize(500)).toBe("500 bytes");
    expect(formatFileSize(12_345)).toBe("12 KB");
    expect(formatFileSize(999_600)).toBe("1 MB");
    expect(formatFileSize(3_400_000)).toBe("3.4 MB");
    expect(formatFileSize(8_000_000)).toBe("8 MB");
    expect(formatFileSize(152_000_000)).toBe("152 MB");
    expect(formatFileSize(2_500_000_000)).toBe("2.5 GB");
  });

  it("formats a video duration", () => {
    expect(formatDuration(7)).toBe("0:07");
    expect(formatDuration(83)).toBe("1:23");
    expect(formatDuration(3723)).toBe("1:02:03");
    expect(formatDuration(6.6)).toBe("0:07");
  });

  it("truncates a long name in the middle", () => {
    expect(middleTruncate("short.pdf")).toBe("short.pdf");
    const cut = middleTruncate("quarterly-report-2026-final-version.pdf", 24);
    expect(cut).toHaveLength(24);
    expect(cut.startsWith("quarterly-r")).toBe(true);
    expect(cut.endsWith("version.pdf")).toBe(true);
    expect(cut).toContain("…");
  });

  it("labels a file by its extension", () => {
    expect(fileExtensionLabel("report.pdf")).toBe("PDF");
    expect(fileExtensionLabel("data.json")).toBe("JSON");
    expect(fileExtensionLabel("Makefile")).toBeNull();
    expect(fileExtensionLabel(".env")).toBeNull();
    expect(fileExtensionLabel("bundle.webmanifest")).toBeNull();
  });
});
