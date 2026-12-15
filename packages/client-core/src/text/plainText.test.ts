import { describe, expect, it } from "vitest";
import { markdownToPlainText } from "./plainText";

describe("markdownToPlainText", () => {
  it("drops emphasis markers", () => {
    expect(markdownToPlainText("**Bold** and *it* and _em_ and ~~gone~~")).toBe(
      "Bold and it and em and gone",
    );
  });

  it("keeps a link's text only", () => {
    expect(
      markdownToPlainText(
        "Filed [ENGAGE-405](argus://issues/ENGAGE-405) and ![shot](a.png)",
      ),
    ).toBe("Filed ENGAGE-405 and shot");
  });

  it("keeps a code span's contents", () => {
    expect(markdownToPlainText("Run `pnpm lint` first")).toBe(
      "Run pnpm lint first",
    );
  });

  it("drops line markers and joins lines", () => {
    expect(markdownToPlainText("## Summary\n- one\n- [x] two\n> quoted")).toBe(
      "Summary one two quoted",
    );
  });

  it("leaves identifiers and arithmetic alone", () => {
    expect(markdownToPlainText("snake_case_name and 2 * 3 * 4")).toBe(
      "snake_case_name and 2 * 3 * 4",
    );
  });

  it("unwraps autolinks", () => {
    expect(markdownToPlainText("See <https://example.com/a>")).toBe(
      "See https://example.com/a",
    );
  });
});
