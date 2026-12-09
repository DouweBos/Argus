import { describe, expect, it } from "vitest";
import { compareVersions, extractVersion, isNewer } from "./version";

describe("extractVersion", () => {
  it.each([
    ["2.1.333 (Claude Code)", "2.1.333"],
    ["codex-cli 0.46.0", "0.46.0"],
    ["0.9.0\n", "0.9.0"],
    ["v1.5.27", "1.5.27"],
    ["opencode 0.15.2-beta.1", "0.15.2-beta.1"],
  ])("reads %j", (output, version) => {
    expect(extractVersion(output)).toBe(version);
  });

  it("returns null without a version", () => {
    expect(extractVersion("command not found")).toBeNull();
  });
});

describe("compareVersions", () => {
  it.each([
    ["2.1.340", "2.1.333", 1],
    ["2.1.333", "2.1.340", -1],
    ["1.10.0", "1.9.9", 1],
    ["1.2", "1.2.0", 0],
    ["v1.5.27", "1.5.27", 0],
    ["1.0.0", "1.0.0-beta.2", 1],
    ["1.0.0-beta.10", "1.0.0-beta.2", 1],
    ["1.0.0-alpha", "1.0.0-beta", -1],
    ["1.0.0-1", "1.0.0-alpha", -1],
  ])("%s vs %s", (a, b, sign) => {
    expect(Math.sign(compareVersions(a, b))).toBe(sign);
  });

  it("treats garbage as equal, so it never offers an update", () => {
    expect(isNewer("nightly", "2.0.0")).toBe(false);
  });
});
