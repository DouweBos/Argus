import type { PullRequestCheck } from "../github/prDetail";
import { describe, expect, it } from "vitest";
import { checksClean } from "./automationPrReviewTools";

function check(conclusion: PullRequestCheck["conclusion"]): PullRequestCheck {
  return {
    conclusion,
    detailsUrl: null,
    name: "ci",
    status: null,
    description: null,
    isRequired: false,
  };
}

describe("checksClean", () => {
  it("is green only when every check finished without failing", () => {
    expect(checksClean([check("success"), check("skipped")])).toBe(true);
    expect(checksClean([check("success"), check("failure")])).toBe(false);
  });

  it("is unknown with no checks or one still running", () => {
    expect(checksClean([])).toBeNull();
    expect(checksClean([check("success"), check(null)])).toBeNull();
  });
});
