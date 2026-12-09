import { describe, expect, it } from "vitest";
import { brewVersion, pickDistTag } from "./sources";

describe("pickDistTag", () => {
  it("takes the channel's tag", () => {
    expect(
      pickDistTag({ latest: "2.1.340", stable: "2.1.320" }, "stable"),
    ).toBe("2.1.320");
  });

  it("falls back to latest when the channel has no tag", () => {
    expect(pickDistTag({ latest: "0.48.1" }, "stable")).toBe("0.48.1");
  });

  it("returns null for anything else", () => {
    expect(pickDistTag("nope", "latest")).toBeNull();
  });
});

describe("brewVersion", () => {
  it("reads a cask, dropping its build suffix", () => {
    expect(brewVersion({ casks: [{ version: "2.1.340,abc123" }] }, true)).toBe(
      "2.1.340",
    );
  });

  it("reads a formula's stable version", () => {
    expect(
      brewVersion({ formulae: [{ versions: { stable: "0.9.0" } }] }, false),
    ).toBe("0.9.0");
  });
});
