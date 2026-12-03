import { describe, expect, it } from "vitest";
import { artifactEnv } from "./runner";

describe("artifactEnv", () => {
  it("turns Artifacts on unless the setting is off, and never lets the CLI open a browser", () => {
    expect(artifactEnv(true)).toEqual({
      CLAUDE_CODE_ARTIFACT: "1",
      CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "0",
    });
    expect(artifactEnv(false).CLAUDE_CODE_ARTIFACT).toBe("0");
  });
});
