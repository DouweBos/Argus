import { describe, expect, it } from "vitest";
import { formatByteCount } from "./DeletePathsDialog";

describe("formatByteCount", () => {
  it("reads like Finder", () => {
    expect(formatByteCount(0)).toBe("0 bytes");
    expect(formatByteCount(812_000)).toBe("812 KB");
    expect(formatByteCount(4_210_000_000)).toBe("4.2 GB");
    expect(formatByteCount(35_712_000_000)).toBe("35.7 GB");
    expect(formatByteCount(999_960)).toBe("1.0 MB");
    expect(formatByteCount(120_000_000_000)).toBe("120 GB");
  });
});
