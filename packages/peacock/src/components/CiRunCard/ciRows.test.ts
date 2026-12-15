import { describe, expect, it } from "vitest";
import { foldCiRows } from "./ciRows";

describe("foldCiRows", () => {
  it("shows the first rows and counts the rest", () => {
    expect(foldCiRows(9, 5, false)).toEqual({ visible: 5, hidden: 4 });
  });

  it("hides nothing when the rows fit", () => {
    expect(foldCiRows(3, 5, false)).toEqual({ visible: 3, hidden: 0 });
  });

  it("folds every row behind a summary", () => {
    expect(foldCiRows(7, 0, false)).toEqual({ visible: 0, hidden: 7 });
  });

  it("expands every row in place", () => {
    expect(foldCiRows(9, 5, true)).toEqual({ visible: 9, hidden: 0 });
  });
});
