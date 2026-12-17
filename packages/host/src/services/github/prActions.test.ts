import { describe, expect, it } from "vitest";
import { ghPrMergeArgs } from "./prActions";

describe("ghPrMergeArgs", () => {
  const pr = { owner: "acme", repo: "luma", number: 482 } as const;

  it("mergesWithTheStrategy", () => {
    expect(ghPrMergeArgs({ ...pr, strategy: "squash" })).toEqual([
      "pr",
      "merge",
      "482",
      "--squash",
      "--repo",
      "acme/luma",
    ]);
  });

  it("bypassMergesAsAdmin", () => {
    expect(ghPrMergeArgs({ ...pr, strategy: "merge", bypass: true })).toEqual([
      "pr",
      "merge",
      "482",
      "--merge",
      "--admin",
      "--repo",
      "acme/luma",
    ]);
  });
});
