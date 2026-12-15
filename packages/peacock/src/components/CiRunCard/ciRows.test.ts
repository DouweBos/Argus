import { describe, expect, it } from "vitest";
import { foldCiRows } from "./ciRows";

describe("foldCiRows", () => {
  it("shows the first rows and counts the rest", () => {
    expect(foldCiRows(9, 5, false)).toEqual({
      visible: 5,
      hidden: 4,
      foldable: false,
    });
  });

  it("hides nothing when the rows fit", () => {
    expect(foldCiRows(3, 5, false)).toEqual({
      visible: 3,
      hidden: 0,
      foldable: false,
    });
  });

  it("folds every row behind a summary", () => {
    expect(foldCiRows(7, 0, false)).toEqual({
      visible: 0,
      hidden: 7,
      foldable: false,
    });
  });

  it("expands every row in place and can fold them again", () => {
    expect(foldCiRows(9, 5, true)).toEqual({
      visible: 9,
      hidden: 0,
      foldable: true,
    });
    expect(foldCiRows(7, 0, true).foldable).toBe(true);
  });

  it("offers no fold when nothing was hidden", () => {
    expect(foldCiRows(3, 5, true).foldable).toBe(false);
  });
});
