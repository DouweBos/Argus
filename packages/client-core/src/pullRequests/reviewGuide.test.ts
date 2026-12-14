import { describe, expect, it } from "vitest";
import {
  canPostReview,
  draftAnchor,
  reviewCommentWire,
  stopFiles,
} from "./reviewGuide";

const hunk = (from: number, to: number) => ({
  lines: Array.from({ length: to - from + 1 }, (_, i) => ({
    newNum: from + i,
    oldNum: from + i,
  })),
});
const file = {
  newPath: "src/a.ts",
  oldPath: "src/a.ts",
  status: "M",
  hunks: [hunk(1, 5), hunk(40, 45)],
};

describe("review guide", () => {
  it("stopsShowOnlyTheirHunks", () => {
    const ranged = stopFiles([file], {
      paths: ["src/a.ts", "gone.ts"],
      ranges: [{ path: "src/a.ts", side: "new", start: 42, end: 43 }],
    });
    expect(ranged).toHaveLength(1);
    expect(ranged[0].hunks).toEqual([hunk(40, 45)]);
    const whole = stopFiles([file], { paths: ["src/a.ts"], ranges: [] });
    expect(whole[0].hunks).toHaveLength(2);
  });

  it("draftsPostAsInlineReviewComments", () => {
    expect(draftAnchor({ type: "remove", oldNum: 4 })).toEqual({
      side: "old",
      line: 4,
    });
    expect(draftAnchor({ type: "add", newNum: 9 })).toEqual({
      side: "new",
      line: 9,
    });
    expect(draftAnchor({ type: "no-newline" })).toBeNull();
    expect(
      reviewCommentWire({
        id: "d",
        path: "a.ts",
        side: "old",
        start: 4,
        end: 4,
        body: "Why?",
      }),
    ).toEqual({ path: "a.ts", side: "LEFT", line: 4, body: "Why?" });
    expect(
      reviewCommentWire({
        id: "d",
        path: "a.ts",
        side: "new",
        start: 2,
        end: 5,
        body: "Split",
      }),
    ).toMatchObject({ side: "RIGHT", line: 5, start_line: 2 });
  });

  it("onlyAnApprovalPostsEmpty", () => {
    expect(canPostReview("APPROVE", 0, "")).toBe(true);
    expect(canPostReview("COMMENT", 0, "  ")).toBe(false);
    expect(canPostReview("REQUEST_CHANGES", 1, "")).toBe(true);
    expect(canPostReview("COMMENT", 0, "Looks good")).toBe(true);
  });
});
