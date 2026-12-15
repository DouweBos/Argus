import { describe, expect, it } from "vitest";
import { reportPreview } from "./reportPreview";

describe("reportPreview", () => {
  it("reads a report's first line as plain text", () => {
    expect(
      reportPreview({
        report_blocks: null,
        report_markdown:
          "## **Filed** [ENGAGE-405](argus://issues/ENGAGE-405)\nmore",
      }),
    ).toBe("Filed ENGAGE-405");
  });
});
