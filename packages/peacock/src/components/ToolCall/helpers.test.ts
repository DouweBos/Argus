import { describe, expect, it } from "vitest";
import { ASK_TEAMMATE_TOOL, toolLabel, toolSummary } from "./helpers";

describe("ask_teammate", () => {
  it("is labelled by the teammate it asks", () => {
    expect(toolLabel(ASK_TEAMMATE_TOOL, { handle: "@reviewer" }, true)).toBe(
      "Asking @reviewer…",
    );
    expect(toolLabel(ASK_TEAMMATE_TOOL, { handle: "reviewer" }, false)).toBe(
      "Asked @reviewer",
    );
  });

  it("summarises as the question, clipped to 80 characters", () => {
    expect(toolSummary(ASK_TEAMMATE_TOOL, { message: "Is it safe?" })).toBe(
      "Is it safe?",
    );
    expect(toolSummary(ASK_TEAMMATE_TOOL, { message: "x".repeat(100) })).toBe(
      `${"x".repeat(80)}…`,
    );
  });

  it("leaves other tools named as they are", () => {
    expect(toolLabel("Bash", {}, true)).toBe("Bash");
  });
});
