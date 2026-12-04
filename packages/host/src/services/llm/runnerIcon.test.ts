import type { LlmRunner } from "@argus/agent-runner/types";
import { RUNNER_MARKS } from "@argus/remote-protocol/runnerMarks";
import { describe, expect, it } from "vitest";
import { getRunnerById, runnerIcon } from "./registry";

function runner(fields: Partial<LlmRunner> & { id: string }): LlmRunner {
  return { ...getRunnerById("claude-code")!, ...fields } as LlmRunner;
}

describe("runnerIcon", () => {
  it("sends each built-in runner its vendored mark", () => {
    expect(runnerIcon(getRunnerById("claude-code")!)).toEqual(
      RUNNER_MARKS["claude-code"],
    );
    expect(runnerIcon(getRunnerById("gemini")!)).toEqual(RUNNER_MARKS.gemini);
  });

  it("gives a custom runner the mark of the runner it derives from", () => {
    expect(
      runnerIcon(
        runner({ id: "custom:fast", isCustom: true, baseRunnerId: "codex" }),
      ),
    ).toEqual(RUNNER_MARKS.codex);
  });

  it("uses a runner's own SVG, sanitized", () => {
    const icon = runnerIcon(
      runner({
        id: "registry:x",
        iconSvg:
          '<svg viewBox="0 0 8 8"><path onload="alert(1)" d="M0 0h8v8z"/></svg>',
      }),
    );
    expect(icon).toEqual({
      minX: 0,
      minY: 0,
      width: 8,
      height: 8,
      paths: [{ d: "M0 0h8v8z", evenOdd: false }],
    });
  });

  it("is null without a mark, so clients draw the generic glyph", () => {
    expect(runnerIcon(getRunnerById("fx")!)).toBeNull();
    expect(
      runnerIcon(runner({ id: "registry:y", iconSvg: "<svg><script/></svg>" })),
    ).toBeNull();
  });
});
